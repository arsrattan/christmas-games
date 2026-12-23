import { judgeAnswer } from './judge.js'

// The auto host: runs a Jeopardy game with no human at /gm. It does what the GM would tap,
// on a clock, after every state change:
//   board      the picking team picks on a phone; after PICK_MS it picks a random tile for them
//   clue       players read the clue (the TV can read it aloud too); then buzzers open for everyone
//   buzz       nobody buzzes within BUZZ_MS → "nobody got it"
//   answering  the buzzer types or says their answer on their phone; judge.js decides;
//              no answer within ANSWER_MS → wrong
//   wager      Daily Double: wagers half the max if the leader doesn't
//   dd-clue    any picking-team phone answers; same judging
//   stone      votes close when everyone has voted, or after VOTE_MS; ties go to a random leader
//   reveal     back to the board after REVEAL_MS
// The GM console still works the whole time and always wins: a GM tap changes the stage, and the
// auto host just picks up from the new stage.

const ms = (name, dflt) => Math.max(1000, Number(process.env[name]) || dflt)
export const TIMES = {
  pick: ms('AUTO_PICK_MS', 45000),
  readMin: ms('AUTO_READ_MIN_MS', 5000),
  buzz: ms('AUTO_BUZZ_MS', 15000),
  answer: ms('AUTO_ANSWER_MS', 20000),
  vote: ms('AUTO_VOTE_MS', 30000),
  reveal: ms('AUTO_REVEAL_MS', 7000),
  wager: ms('AUTO_WAGER_MS', 20000),
}
const WORD_MS = Math.max(50, Number(process.env.AUTO_WORD_MS) || 380)

/** About how long the TV takes to read a clue aloud. */
export function readMs(question) {
  const words = String(question || '').trim().split(/\s+/).filter(Boolean).length
  return Math.max(TIMES.readMin, words * WORD_MS + 1500)
}

const pick = list => list[Math.floor(Math.random() * list.length)]

export class AutoHost {
  constructor(room, enabled, readAloud = false) {
    this.room = room
    this.enabled = !!enabled
    this.readAloud = !!readAloud // the TV speaks each clue; off = players read it on screen
    this.timer = null
    this.key = null
    this.deadline = null // epoch ms the current step ends, for countdowns
    this.answer = null // { clueKey, playerId, name, text, status: 'judging' | 'right' | 'wrong', how }
    this.judging = false
  }

  setEnabled(on) {
    this.enabled = !!on
    this.key = null
    this.plan()
    return null
  }

  stop() { clearTimeout(this.timer); this.timer = null; this.deadline = null; this.key = null }

  clueKey(g) { return g?.active ? `${g.active.cat}:${g.active.idx}` : '' }

  /** Called after every sync: (re)arm the one timer for the current stage. */
  plan() {
    const room = this.room
    const g = room.phase === 'game' ? room.game : null
    if (!this.enabled || !g) { this.stop(); return }
    const st = g.publicState()
    const voteKey = st.vote ? `${st.vote.votedCount}/${st.vote.voterCount}` : ''
    const key = [g.stage, this.clueKey(g), g.buzzed || '', g.lockedTeamIds.length, voteKey, g.wager ?? ''].join('|')
    if (key === this.key) return
    this.key = key
    clearTimeout(this.timer)
    this.timer = null
    this.deadline = null
    if (g.paused) return
    const hold = g.holdMs?.() || 0
    const at = (wait, fn) => {
      const t = hold + wait
      this.deadline = Date.now() + t
      this.timer = setTimeout(() => { this.timer = null; if (this.key === key) this.act(fn) }, t)
      this.timer.unref?.()
    }
    switch (g.stage) {
      case 'board': return at(TIMES.pick, () => this.autoPick())
      case 'clue': return at(readMs(g.clue()?.question), () => g.openBuzzers())
      case 'buzz': return at(TIMES.buzz, () => g.nobody())
      case 'answering': return at(TIMES.answer, () => { if (!this.judging) return this.verdict(false, 'time') })
      case 'wager': return at(TIMES.wager, () => g.setWager(Math.max(5, Math.floor((g.wagerMax() || 500) / 2))))
      case 'dd-clue': return at(readMs(g.clue()?.question) + TIMES.answer, () => { if (!this.judging) return this.verdict(false, 'time') })
      case 'stone': {
        const all = st.vote && st.vote.voterCount > 0 && st.vote.votedCount >= st.vote.voterCount
        return at(all ? 1500 : TIMES.vote, () => this.closeVote())
      }
      case 'reveal': return at(TIMES.reveal, () => {
        const r = g.backToBoard()
        if (r === 'end') room.phase = 'end'
      })
      default: return undefined
    }
  }

  /** Run a step and broadcast. */
  act(fn) {
    try { fn() } catch (e) { console.error('[auto host]', e) }
    this.room.sync()
  }

  autoPick() {
    const g = this.room.game
    const open = []
    g.board.forEach((c, ci) => c.clues.forEach((cl, i) => { if (!cl.done) open.push([ci, i]) }))
    if (!open.length) return
    // easiest first, like a real host would nudge a stuck team
    const low = Math.min(...open.map(([ci, i]) => g.board[ci].clues[i].value))
    const [ci, i] = pick(open.filter(([c, j]) => g.board[c].clues[j].value === low))
    g.select(ci, i)
  }

  closeVote() {
    const g = this.room.game
    if (g.stage !== 'stone') return
    if (!g.closeVote()) return
    // tie or no votes: a random leader (or anyone on the team) gets it
    const counts = g.tally()
    const top = Math.max(0, ...counts.values())
    const leaders = [...counts].filter(([, n]) => n === top).map(([id]) => id)
    const id = pick(leaders.length ? leaders : g.candidates().map(c => c.id))
    if (id) g.awardStone(id)
  }

  /** Apply a verdict for the current answerer, if the game hasn't moved on. */
  verdict(correct, how) {
    const g = this.room.game
    if (!g || !['answering', 'dd-clue'].includes(g.stage)) return
    if (this.answer && this.answer.clueKey === this.clueKey(g) && this.answer.status === 'judging') {
      this.answer.status = correct ? 'right' : 'wrong'
      this.answer.how = how
    } else if (how === 'time') {
      const p = g.stage === 'answering' ? this.room.players.get(g.buzzed) : null
      this.answer = { clueKey: this.clueKey(g), playerId: p?.id || null, name: p?.name || null, text: '', status: 'wrong', how: 'time' }
    }
    g.judge(!!correct)
  }

  /** A phone submitted a typed or spoken answer. Returns an error string or null (judging continues async). */
  submit(player, rawText) {
    const g = this.room.phase === 'game' ? this.room.game : null
    if (!g) return 'No game running'
    const text = String(rawText || '').trim().slice(0, 140)
    if (!text) return 'Type or say an answer first'
    if (g.stage === 'answering') {
      if (g.buzzed !== player.id) return "It's not your turn to answer"
    } else if (g.stage === 'dd-clue') {
      if (player.teamId !== g.pickingTeamId) return 'Only the Daily Double team answers'
    } else return 'No question to answer right now'
    if (this.judging) return 'Already judging an answer'
    const clue = g.clue()
    const key = this.clueKey(g)
    const stage = g.stage
    this.judging = true
    this.answer = { clueKey: key, playerId: player.id, name: player.name, text, status: 'judging' }
    judgeAnswer({ question: clue.question, answer: clue.answer, category: g.category(), given: text })
      .then(({ correct, how }) => {
        this.judging = false
        // still the same answer on the same clue? (the GM may have judged it by hand meanwhile)
        const now = this.room.game
        if (!now || now.stage !== stage || this.clueKey(now) !== key) return
        if (stage === 'answering' && now.buzzed !== player.id) return
        this.act(() => this.verdict(correct, how))
      })
      .catch(e => { this.judging = false; console.error('[auto host] judge', e) })
    return null
  }

  /** What every screen may see. */
  publicState() {
    const g = this.room.game
    const a = this.answer && g && this.answer.clueKey === this.clueKey(g) ? this.answer : null
    return {
      on: this.enabled,
      readAloud: this.enabled && this.readAloud,
      deadline: this.enabled ? this.deadline : null,
      answer: a ? { playerId: a.playerId, name: a.name, text: a.text, status: a.status } : null,
    }
  }
}
