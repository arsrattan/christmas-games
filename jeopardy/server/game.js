import { SLOTS } from './questions.js'
import { STONES } from './stones.js'
import { makeIntro, holdLeft, publicIntro, waitText } from '../../shared/hold.js'

// Team Jeopardy engine. One instance per game (built fresh on start-game / reset).
// Stages: board → clue (GM reads; the picking team gets the first shot) → reveal (they got it)
//                      ↳ wrong or pass → buzz (other teams) → answering → reveal → board …
//         board → wager → dd-clue → reveal (Daily Double: picking team only, no buzzers)
//         board → stone → reveal (Infinity Stone: the room votes on a picking-team member)
//         board → clue … → correct answer → stone → reveal (two-step stone tile with a `prompt`:
//         a normal trivia clue first; the team that gets it right is put to the room vote)
// The room owns players/teams/scores; this owns the board and the clue in play.
// Every action returns an error string (toast) or undefined on success.

const DD_MIN = 5
const DD_FLOOR_MAX = 500

const firstWord = s => String(s || '').trim().split(/\s+/)[0].toLowerCase()

function shuffle(arr) {
  const a = [...arr]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

/** Lay a category's clues into exactly 5 slots. Standard 100–500 values land on their own row;
 *  anything else fills left-to-right in value order. Empty slots start done. */
function slotClues(clues) {
  const slots = Array.from({ length: SLOTS }, (_, i) => ({ value: (i + 1) * 100, question: '', answer: '', dailyDouble: false, done: true, missing: true }))
  const values = clues.map(c => c.value)
  const standard = values.every(v => v % 100 === 0 && v >= 100 && v <= SLOTS * 100) && new Set(values).size === values.length
  clues.slice(0, SLOTS).forEach((c, i) => {
    const idx = standard ? c.value / 100 - 1 : i
    slots[idx] = { value: c.value, question: c.question, answer: c.answer, stone: c.stone || null, prompt: c.prompt || null, dailyDouble: !!c.dailyDouble, audio: c.audio || null, done: false, missing: false }
  })
  if (!standard) {
    // keep padding values increasing after the last real clue
    let last = clues.length ? clues[Math.min(clues.length, SLOTS) - 1].value : 0
    for (let i = Math.min(clues.length, SLOTS); i < SLOTS; i++) { last += 100; slots[i].value = last }
  }
  return slots
}

/** Pinned daily doubles win; otherwise place `count` at random — never the 100 row (slot 0),
 *  at most one per category. */
function placeDailyDoubles(board, count) {
  const pinned = board.some(c => c.clues.some(cl => cl.dailyDouble && !cl.missing))
  const free = (cl, idx) => idx > 0 && !cl.missing && !cl.stone
  if (pinned) return
  const n = Math.max(0, Math.floor(Number(count) || 0))
  const cats = shuffle(board.map((c, i) => i).filter(i => board[i].clues.some(free)))
  for (const ci of cats.slice(0, n)) {
    const options = board[ci].clues.map((cl, idx) => idx).filter(idx => free(board[ci].clues[idx], idx))
    const pick = options[Math.floor(Math.random() * options.length)]
    board[ci].clues[pick].dailyDouble = true
  }
}

export class JeopardyGame {
  constructor(room, categories, { dailyDoubles = 0 } = {}) {
    this.room = room
    this.board = categories.map(c => ({ name: c.name, clues: slotClues(c.clues) }))
    placeDailyDoubles(this.board, dailyDoubles)
    this.stage = 'board'
    this.active = null // { cat, idx }
    this.wager = null
    this.buzzed = null // playerId
    this.lockedTeamIds = []
    this.lastResult = null
    this.votes = new Map() // voterId -> candidateId (stone stage)
    // pop-up explainers: each mechanic is introduced the first time it comes up in this game
    this.runId = Date.now().toString(36)
    this.seen = new Set()
    this.intro = null // { id, key, until }
    this.tune = null // { n, cmd: 'play' | 'stop' }: the GM's controls for a clue's song clip
    const teams = room.teamList().filter(t => t.memberIds.length)
    this.pickingTeamId = teams.length ? teams[Math.floor(Math.random() * teams.length)].id : null
  }

  clue() { return this.active ? this.board[this.active.cat].clues[this.active.idx] : null }
  category() { return this.active ? this.board[this.active.cat].name : null }
  allDone() { return this.board.every(c => c.clues.every(cl => cl.done)) }

  /** Player ids who can't buzz on the active category (first name matches the category). */
  sittingOutIds() {
    const cat = this.category()
    if (!cat) return []
    const key = firstWord(cat)
    return [...this.room.players.values()].filter(p => firstWord(p.name) === key).map(p => p.id)
  }

  wagerMax() {
    const team = this.room.teams.get(this.pickingTeamId)
    return Math.max(team?.score || 0, DD_FLOOR_MAX)
  }

  /** Teams that could still buzz: not locked out, with at least one connected, eligible member. */
  eligibleTeamIds() {
    const out = new Set(this.sittingOutIds())
    return this.room.teamList()
      .filter(t => !this.lockedTeamIds.includes(t.id))
      .filter(t => t.memberIds.some(id => { const p = this.room.players.get(id); return p?.connected && !out.has(id) }))
      .map(t => t.id)
  }

  /** May this player act for the picking team (leader, or any connected member if the leader is offline)? */
  canActForPicker(player) {
    if (!player.teamId || player.teamId !== this.pickingTeamId) return false
    const team = this.room.teams.get(player.teamId)
    if (!team) return false
    if (team.leaderId === player.id) return true
    const leader = this.room.players.get(team.leaderId)
    return !leader || !leader.connected
  }

  // ---------- transitions ----------
  select(cat, idx) {
    if (this.stage !== 'board') return 'Not picking right now'
    const c = Number(cat), i = Number(idx)
    const clue = this.board[c]?.clues[i]
    if (!clue) return 'No such clue'
    if (clue.done) return 'That one has been played'
    this.active = { cat: c, idx: i }
    this.wager = null
    this.buzzed = null
    this.lockedTeamIds = []
    this.lastResult = null
    this.votes = new Map()
    this.tune = clue.audio ? { n: (this.tune?.n || 0) + 1, cmd: 'play' } : null
    if (clue.stone && !clue.prompt && this.candidates().length) this.stage = 'stone'
    else this.stage = clue.dailyDouble && this.room.teams.has(this.pickingTeamId) ? 'wager' : 'clue'
    if (this.stage === 'stone') this.introduce('stone')
    else if (this.stage === 'wager') this.introduce('daily-double')
    else if (this.sittingOutIds().length && !this.seen.has('sit-out')) this.introduce('sit-out')
    else if (this.room.teams.has(this.pickingTeamId)) this.introduce('first-shot')
  }

  /** Flag a mechanic for the pop-up card, once per game. */
  introduce(id) {
    if (this.seen.has(id)) return
    this.seen.add(id)
    this.intro = makeIntro(id, this.runId)
  }

  /** ms left on the pop-up card; buzzers wait for it. */
  holdMs() { return holdLeft(this.intro) }

  /** The picking team gets the first shot at a normal clue. */
  hasFirstShot() {
    return this.stage === 'clue' && this.room.teams.has(this.pickingTeamId) && !this.lockedTeamIds.includes(this.pickingTeamId)
  }

  // ---------- Infinity Stones ----------
  /** Who can receive the stone: everyone on the picking team. */
  candidates() {
    const team = this.room.teams.get(this.pickingTeamId)
    return team ? team.memberIds.map(id => this.room.players.get(id)).filter(Boolean) : []
  }

  /** Who votes: everyone not on the picking team. */
  voters() {
    return [...this.room.players.values()].filter(p => p.teamId !== this.pickingTeamId)
  }

  vote(player, candidateId) {
    if (this.stage !== 'stone') return 'No vote right now'
    if (player.teamId === this.pickingTeamId) return 'Your team is on the spot — the rest of the room votes!'
    if (!this.candidates().some(c => c.id === candidateId)) return 'Vote for someone on the picking team'
    this.votes.set(player.id, candidateId)
  }

  tally() {
    const counts = new Map(this.candidates().map(c => [c.id, 0]))
    for (const [voterId, cid] of this.votes) {
      if (this.room.players.has(voterId) && counts.has(cid)) counts.set(cid, counts.get(cid) + 1)
    }
    return counts
  }

  /** GM: award to the clear winner of the vote. On a tie, the GM taps one of the tied names. */
  closeVote() {
    if (this.stage !== 'stone') return 'No vote running'
    const counts = this.tally()
    const top = Math.max(0, ...counts.values())
    const leaders = [...counts].filter(([, n]) => n === top).map(([id]) => id)
    if (!top) return 'No votes yet — wait for votes or award it directly'
    if (leaders.length > 1) {
      const names = leaders.map(id => this.room.players.get(id)?.name).join(' and ')
      return `Tie between ${names} — tap one of them to award the stone`
    }
    return this.awardStone(leaders[0])
  }

  /** Two-step stone tile answered correctly: put the answering team to the room vote. */
  toStoneVote() {
    const clue = this.clue()
    if (!clue?.stone || !clue.prompt || !this.candidates().length) return false
    this.buzzed = null
    this.votes = new Map()
    this.stage = 'stone'
    this.introduce('stone')
    return true
  }

  awardStone(playerId) {
    if (this.stage !== 'stone') return 'No vote running'
    const p = this.room.players.get(playerId)
    if (!p || p.teamId !== this.pickingTeamId) return 'The stone goes to someone on the picking team'
    const clue = this.clue()
    const counts = this.tally()
    this.room.stones[clue.stone] = { playerId: p.id, name: p.name, teamId: p.teamId }
    if (!clue.prompt) this.room.addTeamScore(p.teamId, clue.value) // two-step tiles scored when answered
    this.lastResult = {
      correct: true, nobody: false, teamId: p.teamId, playerName: p.name, delta: clue.prompt ? 0 : clue.value, answer: clue.prompt ? clue.answer : null,
      stone: clue.stone, votes: [...counts].map(([id, n]) => ({ id, name: this.room.players.get(id)?.name, n })).sort((a, b) => b.n - a.n),
    }
    clue.done = true
    this.stage = 'reveal'
  }

  setWager(amount) {
    if (this.stage !== 'wager') return 'No wager to make right now'
    const n = Math.floor(Number(amount))
    const max = this.wagerMax()
    if (!Number.isFinite(n) || n < DD_MIN || n > max) return `Wager between ${DD_MIN} and ${max}`
    this.wager = n
    this.stage = 'dd-clue'
  }

  /** GM: play (from the top) or stop the active clue's song clip on the TV. */
  tuneCmd(cmd) {
    const clue = this.clue()
    if (!clue?.audio || this.stage === 'board') return 'This clue has no song clip'
    if (cmd !== 'play' && cmd !== 'stop') return 'Unknown command'
    this.tune = { n: (this.tune?.n || 0) + 1, cmd }
  }

  /** GM override: skip the first shot and open the buzzers to every team. */
  openBuzzers() {
    if (this.stage !== 'clue') return 'Buzzers can only open after the clue is read'
    this.stage = 'buzz'
  }

  /** The picking team passes on its first shot: no penalty, the other teams can buzz. */
  pass() {
    if (!this.hasFirstShot()) return 'Nobody is on a first shot'
    this.firstShotMissed(0, true)
  }

  firstShotMissed(delta, passed) {
    const teamId = this.pickingTeamId
    if (delta) this.room.addTeamScore(teamId, delta)
    this.lastResult = { correct: false, nobody: false, teamId, playerName: null, delta, firstShot: true, passed: !!passed }
    this.lockedTeamIds.push(teamId)
    if (this.eligibleTeamIds().length) {
      this.stage = 'buzz'
      this.introduce('steal')
    } else this.finish(!delta) // no one else can buzz: a pass ends as "nobody", a miss keeps its result
  }

  buzz(player) {
    if (this.stage !== 'buzz') return 'Buzzers are closed'
    if (this.holdMs()) return waitText(this.holdMs())
    if (!player.teamId || !this.room.teams.has(player.teamId)) return 'Join a team first!'
    if (this.lockedTeamIds.includes(player.teamId)) return 'Your team is locked out for this clue!'
    if (this.sittingOutIds().includes(player.id)) return "This one's about you — sit tight!"
    this.buzzed = player.id
    this.stage = 'answering'
  }

  judge(correct) {
    const clue = this.clue()
    if (this.stage === 'dd-clue') {
      const delta = correct ? this.wager : -this.wager
      this.room.addTeamScore(this.pickingTeamId, delta)
      this.lastResult = { correct: !!correct, nobody: false, teamId: this.pickingTeamId, playerName: null, delta }
      return this.finish()
    }
    if (this.stage === 'clue') {
      if (!this.hasFirstShot()) return 'Open the buzzers first'
      if (!correct) return this.firstShotMissed(-Math.floor(clue.value / 2), false)
      this.room.addTeamScore(this.pickingTeamId, clue.value)
      this.lastResult = { correct: true, nobody: false, teamId: this.pickingTeamId, playerName: null, delta: clue.value, firstShot: true }
      return this.toStoneVote() || this.finish()
    }
    if (this.stage !== 'answering') return 'Nobody is answering'
    const p = this.room.players.get(this.buzzed)
    const teamId = p?.teamId || null
    if (correct) {
      this.room.addTeamScore(teamId, clue.value)
      this.lastResult = { correct: true, nobody: false, teamId, playerName: p?.name || null, delta: clue.value }
      if (teamId && this.room.teams.has(teamId)) this.pickingTeamId = teamId
      return this.toStoneVote() || this.finish()
    }
    const delta = -Math.floor(clue.value / 2)
    this.room.addTeamScore(teamId, delta)
    this.lastResult = { correct: false, nobody: false, teamId, playerName: p?.name || null, delta }
    if (teamId && !this.lockedTeamIds.includes(teamId)) this.lockedTeamIds.push(teamId)
    this.buzzed = null
    if (this.eligibleTeamIds().length) this.stage = 'buzz'
    else this.finish() // every team is out: reveal, keeping the last wrong answer as the result
  }

  nobody() {
    if (!['clue', 'buzz', 'answering'].includes(this.stage)) return 'Nothing to pass on'
    this.finish(true)
  }

  finish(nobody = false) {
    const clue = this.clue()
    if (clue) clue.done = true
    if (nobody) {
      // nobody got it (or every team is locked out): no score change
      this.lastResult = { correct: false, nobody: true, teamId: null, playerName: null, delta: 0 }
    }
    this.buzzed = null
    this.stage = 'reveal'
  }

  /** Returns 'end' when the board is cleared. */
  backToBoard() {
    if (this.stage !== 'reveal') return 'Finish the clue first'
    this.active = null
    this.wager = null
    this.lockedTeamIds = []
    this.intro = null
    this.tune = null
    this.stage = 'board'
    if (this.allDone()) return 'end'
  }

  setPicker(teamId) {
    if (!this.room.teams.has(teamId)) return 'No such team'
    this.pickingTeamId = teamId
  }

  // ---------- room hooks ----------
  /** A team disappeared (emptied/removed): hand off picking, unlock it. */
  onTeamRemoved(teamId) {
    this.lockedTeamIds = this.lockedTeamIds.filter(id => id !== teamId)
    if (this.pickingTeamId === teamId) {
      const teams = this.room.teamList()
      this.pickingTeamId = teams.length ? teams[0].id : null
      if (this.stage === 'wager') { this.stage = 'clue' } // no one left to wager — play it as a normal clue
      if (this.stage === 'stone') { this.votes = new Map(); if (!this.candidates().length) this.stage = 'clue' }
    }
  }

  /** A player was kicked or moved: if they were answering, reopen the buzzers. */
  onPlayerGone(playerId) {
    this.votes?.delete(playerId)
    for (const [v, c] of this.votes || []) if (c === playerId) this.votes.delete(v)
    if (this.buzzed === playerId) { this.buzzed = null; this.stage = 'buzz' }
  }

  // ---------- views ----------
  publicState() {
    const clue = this.clue()
    const buzzedPlayer = this.buzzed ? this.room.players.get(this.buzzed) : null
    return {
      stage: this.stage,
      pickingTeamId: this.pickingTeamId,
      board: this.board.map(c => ({ name: c.name, clues: c.clues.map(cl => ({ value: cl.value, done: cl.done })) })),
      vote: this.stage === 'stone' ? {
        candidates: this.candidates().map(p => ({ id: p.id, name: p.name })),
        votedCount: [...this.votes.keys()].filter(id => this.room.players.has(id)).length,
        voterCount: this.voters().length,
      } : null,
      active: clue ? {
        cat: this.active.cat,
        idx: this.active.idx,
        category: this.category(),
        value: clue.value,
        // a Daily Double's clue stays hidden until the wager is in
        question: this.stage === 'wager' ? null : clue.question,
        dailyDouble: !!clue.dailyDouble,
        stone: clue.stone || null,
        stoneColor: clue.stone ? STONES[clue.stone].color : null,
        answer: this.stage === 'reveal' && (!clue.stone || clue.prompt) ? clue.answer : null,
        prompt: this.stage === 'stone' || this.stage === 'reveal' ? clue.prompt || null : null,
        audio: this.stage === 'wager' ? null : clue.audio || null,
      } : null,
      tune: this.tune && this.stage !== 'wager' ? { ...this.tune } : null,
      wager: this.wager,
      wagerMax: this.stage === 'wager' ? this.wagerMax() : null,
      buzzed: buzzedPlayer ? { playerId: buzzedPlayer.id, name: buzzedPlayer.name, teamId: buzzedPlayer.teamId } : null,
      lockedTeamIds: [...this.lockedTeamIds],
      sittingOutIds: this.sittingOutIds(),
      lastResult: this.lastResult ? { ...this.lastResult } : null,
      firstShot: this.hasFirstShot(),
      intro: publicIntro(this.intro),
    }
  }

  gmSecret() {
    const clue = this.clue()
    return {
      answer: clue ? (clue.stone && (!clue.prompt || this.stage === 'stone') ? 'Room vote — no right answer' : clue.answer) : null,
      // live tally for the GM only, so the TV can keep the suspense
      tally: this.stage === 'stone' ? [...this.tally()].map(([id, n]) => ({ id, name: this.room.players.get(id)?.name, n })) : null,
    }
  }

  /** What a phone needs privately: its own vote. */
  playerVote(playerId) { return this.votes.get(playerId) || null }
}
