import crypto from 'crypto'
import { saveSnapshot, loadSnapshot } from './persist.js'
import { loadQuestions } from './questions.js'
import { JeopardyGame } from './game.js'
import { STONES } from './stones.js'
import { AutoHost } from './autohost.js'
import { heroById, cleanHeroId } from '../../shared/heroes.js'

export const TITLE = (process.env.TITLE || 'Merry Doomsday').trim()

// Teams that exist from the start (players just tap one). Comma-separated `Name:#color` pairs.
const DEFAULT_TEAMS = 'Avengers:#d0433b,X-Men:#e7b93c,Fantastic Four:#4a9fe8'

// Extra teams players create get the next color in turn.
export const TEAM_COLORS = [
  '#2fbf71', // tinsel green
  '#9b5cf6', // power purple
  '#f2913d', // soul orange
  '#e8e2cf', // snow
  '#c8423f', // holly
  '#3fb8b0', // ice
]

const NAME_MAX = 20
const TEAM_NAME_MAX = 24

/** TEAMS env (or the default) → [{ name, color, icon: null }]. */
function envTeams() {
  const spec = process.env.TEAMS != null ? process.env.TEAMS : DEFAULT_TEAMS
  return spec.split(',').map(x => x.trim()).filter(Boolean).map(part => {
    const [name, color] = part.split(':').map(x => x.trim())
    return { name, color, icon: null }
  })
}

/**
 * The one room: players, teams (scores are per team), the question board and the game.
 * nsp: the Socket.IO namespace (only nsp.sockets is used). opts (all optional, env/defaults
 * otherwise): { title, teams: [{ name, color, icon }], sheetUrl, questionsCsv, stateFile, dailyDoubles }.
 * Construction restores the snapshot (if any) and seeds the configured teams.
 */
export class Room {
  constructor(nsp, code, opts = {}) {
    this.nsp = nsp
    this.code = code
    this.title = String(opts.title || '').trim() || TITLE
    this.teamSpec = Array.isArray(opts.teams) ? opts.teams : null
    this.sheetUrl = opts.sheetUrl // undefined → SHEET_CSV_URL, '' → no sheet
    this.questionsCsv = opts.questionsCsv || null
    this.stateFile = opts.stateFile || null
    this.players = new Map() // id -> { id, name, heroId, teamId, connected, socketId }
    this.teams = new Map() // id -> { id, name, color, leaderId, score, memberIds: [] (join order) }
    this.colorIndex = 0
    this.displays = new Set()
    this.gms = new Set()
    this.phase = 'lobby' // 'lobby' | 'game' | 'end'
    this.game = null // JeopardyGame
    this.questions = { categories: [], source: 'file', error: null }
    this.stones = {} // 'Mind' -> { playerId, name, teamId }
    const dd = opts.dailyDoubles != null ? opts.dailyDoubles : process.env.DAILY_DOUBLES
    this.dailyDoubles = dd != null && dd !== '' ? Math.max(0, Math.floor(Number(dd) || 0)) : 0
    const ah = opts.autoHost != null ? opts.autoHost : process.env.AUTO_HOST
    const truthy = v => v === true || /^(1|true|yes|on)$/i.test(String(v ?? ''))
    const ra = opts.readAloud != null ? opts.readAloud : process.env.READ_ALOUD
    this.auto = new AutoHost(this, truthy(ah), truthy(ra))
    this.restored = loadSnapshot(this) // { players, teams, savedAt } or null
    this.seedTeams()
  }

  /**
   * Make sure the configured teams exist (after any snapshot restore). TEAMS="" turns this off.
   * A seeded team that already exists (restored) takes the configured color and icon.
   */
  seedTeams() {
    for (const spec of this.teamSpec || envTeams()) {
      const name = String(spec?.name || '').trim().replace(/\s+/g, ' ').slice(0, TEAM_NAME_MAX)
      if (!name) continue
      const icon = typeof spec.icon === 'string' && spec.icon.trim() ? spec.icon.trim() : null
      const existing = this.teamList().find(t => t.name.trim().toLowerCase() === name.toLowerCase())
      if (existing) {
        if (existing.seeded) {
          if (spec.color) existing.color = spec.color
          existing.icon = icon
        }
        continue
      }
      const team = { id: crypto.randomUUID(), name, color: spec.color || TEAM_COLORS[this.colorIndex++ % TEAM_COLORS.length], icon, leaderId: null, score: 0, memberIds: [], seeded: true }
      this.teams.set(team.id, team)
    }
  }

  async loadQuestions() {
    this.questions = await loadQuestions({ sheetUrl: this.sheetUrl, questionsCsv: this.questionsCsv })
    return this.questions
  }

  // ---------- membership ----------
  addDisplay(socket) { this.displays.add(socket); socket.data.role = 'host' }
  addGM(socket) { this.gms.add(socket); socket.data.role = 'gm' }

  /** heroId: undefined keeps the stored hero, null clears it (caller has validated it). */
  addPlayer(socket, { playerId, name, heroId }) {
    let p = this.players.get(playerId)
    if (!p) {
      p = { id: playerId, name, heroId: null, teamId: null, connected: true, socketId: socket.id }
      this.players.set(playerId, p)
    }
    // a stale socket for the same phone (old tab) stops receiving updates
    p.name = name.slice(0, NAME_MAX)
    p.connected = true
    p.socketId = socket.id
    socket.data.role = 'player'
    socket.data.playerId = playerId
    const heroChanged = heroId !== undefined && heroId !== p.heroId
    if (heroId !== undefined) p.heroId = heroId
    this.autoTeam(p, heroChanged)
  }

  /**
   * A hero card puts its holder on their faction's team: whenever they have no team, and in the
   * lobby when they pick or change their hero. A re-hello with the same hero keeps any team the
   * player or GM chose since. No matching team (custom TEAMS) → the player picks as usual.
   */
  autoTeam(p, heroChanged) {
    const hero = heroById(p.heroId)
    if (!hero) return
    const hasTeam = p.teamId && this.teams.has(p.teamId)
    if (hasTeam && !(this.phase === 'lobby' && heroChanged)) return
    const faction = hero.faction.toLowerCase()
    const team = this.teamList().find(t => t.name.trim().toLowerCase() === faction)
    if (team) this.attachToTeam(p, team)
  }

  /**
   * Hub login: create the player (offline, no socket) or update their name / hero, then put a
   * card holder on their faction team by the autoTeam rule. heroId undefined keeps the stored
   * hero. The hub's registry wins a hero clash. Doesn't sync (the caller does).
   */
  seedPlayer({ id, name, heroId } = {}) {
    if (!id) return
    id = String(id)
    let p = this.players.get(id)
    const clean = String(name || '').trim().replace(/\s+/g, ' ').slice(0, NAME_MAX)
    if (!p) {
      p = { id, name: clean || 'Player', heroId: null, teamId: null, connected: false, socketId: null }
      this.players.set(id, p)
    } else if (clean) p.name = clean
    let heroChanged = false
    if (heroId !== undefined) {
      const hid = cleanHeroId(heroId) || null
      const holder = this.heroHolder(hid, id)
      if (holder) holder.heroId = null
      heroChanged = hid !== p.heroId
      p.heroId = hid
    }
    this.autoTeam(p, heroChanged)
  }

  /** The other player already holding this hero, if any. */
  heroHolder(heroId, playerId) {
    if (!heroId) return null
    return [...this.players.values()].find(p => p.id !== playerId && p.heroId === heroId) || null
  }

  roster() {
    return [...this.players.values()].map(p => ({ id: p.id, name: p.name, heroId: p.heroId || null }))
  }

  nameTaken(name, playerId) {
    const n = (name || '').trim().toLowerCase()
    return [...this.players.values()].some(p => p.id !== playerId && p.name.trim().toLowerCase() === n)
  }

  dropSocket(socket) {
    this.displays.delete(socket)
    this.gms.delete(socket)
    const pid = socket.data.playerId
    if (pid) {
      const p = this.players.get(pid)
      if (p && p.socketId === socket.id) p.connected = false
    }
    this.sync()
  }

  removePlayer(playerId) {
    const p = this.players.get(playerId)
    if (!p) return 'No such player'
    this.game?.onPlayerGone(playerId)
    this.detachFromTeam(p)
    this.players.delete(playerId)
    const s = p.socketId && this.nsp.sockets.get(p.socketId)
    if (s) {
      s.data.playerId = null
      s.emit('kicked')
      s.disconnect(true)
    }
  }

  // ---------- teams ----------
  teamList() { return [...this.teams.values()] }

  addTeamScore(teamId, delta) {
    const t = this.teams.get(teamId)
    if (t) t.score += delta
  }

  teamNameTaken(name, exceptId = null) {
    const n = name.trim().toLowerCase()
    return this.teamList().some(t => t.id !== exceptId && t.name.trim().toLowerCase() === n)
  }

  createTeam(player, rawName) {
    const name = String(rawName || '').trim().replace(/\s+/g, ' ')
    if (!name) return 'Give your team a name!'
    if (name.length > TEAM_NAME_MAX) return `Team names max out at ${TEAM_NAME_MAX} characters`
    if (this.teamNameTaken(name)) return 'That team name is taken — try another!'
    const team = {
      id: crypto.randomUUID(),
      name,
      color: TEAM_COLORS[this.colorIndex++ % TEAM_COLORS.length],
      icon: null,
      leaderId: null,
      score: 0,
      memberIds: [],
    }
    this.teams.set(team.id, team)
    if (player) this.attachToTeam(player, team)
    return null
  }

  /** Take a player off their team: next earliest member leads; an empty team is deleted. */
  detachFromTeam(player) {
    const team = player.teamId && this.teams.get(player.teamId)
    player.teamId = null
    if (!team) return
    team.memberIds = team.memberIds.filter(id => id !== player.id)
    if (!team.memberIds.length && team.seeded) {
      team.leaderId = null
    } else if (!team.memberIds.length) {
      this.teams.delete(team.id)
      this.game?.onTeamRemoved(team.id)
    } else if (team.leaderId === player.id) {
      team.leaderId = team.memberIds[0]
    }
  }

  attachToTeam(player, team) {
    if (player.teamId === team.id) return
    this.detachFromTeam(player)
    player.teamId = team.id
    team.memberIds.push(player.id)
    if (!team.leaderId || !team.memberIds.includes(team.leaderId)) team.leaderId = player.id
  }

  /** Lobby: anyone may switch teams. Mid-game: only a player without a team may join one. */
  canChooseTeam(player) {
    return this.phase === 'lobby' || !player.teamId || !this.teams.has(player.teamId)
  }

  // ---------- game lifecycle ----------
  startGame() {
    if (this.phase === 'game') return 'A game is already running'
    if (!this.teamList().some(t => t.memberIds.length)) return 'Need at least one player on a team first'
    if (!this.questions.categories.length) return 'No questions loaded — check the questions sheet'
    this.game = new JeopardyGame(this, this.questions.categories, { dailyDoubles: this.dailyDoubles })
    this.phase = 'game'
    return null
  }

  resetToLobby() {
    this.game = null
    this.phase = 'lobby'
    this.stones = {}
    for (const t of this.teams.values()) t.score = 0
  }

  // ---------- actions ----------
  async handleAction(socket, { type, payload }, ack) {
    const role = socket.data.role
    const reply = err => {
      this.sync()
      ack?.(err ? { error: err } : { ok: true })
    }
    payload = payload || {}

    if (role === 'gm') return reply(await this.gmAction(type, payload))

    if (role === 'player') {
      const p = this.players.get(socket.data.playerId)
      if (!p) return ack?.({ error: 'Not joined' })
      return reply(this.playerAction(p, type, payload))
    }
    ack?.({ error: 'No permission' })
  }

  async gmAction(type, payload) {
    const g = this.game
    const inGame = this.phase === 'game' && g
    switch (type) {
      case 'start-game': return this.startGame()
      case 'reset': this.resetToLobby(); return null
      case 'end-game':
        if (this.phase !== 'game') return 'No game running'
        this.phase = 'end'
        return null
      case 'reload-questions':
        if (this.phase !== 'lobby') return 'Reload questions from the lobby'
        await this.loadQuestions()
        console.log(`[questions] reloaded ${describeQuestions(this.questions)}`)
        return this.questions.categories.length ? null : (this.questions.error || 'No questions loaded')
      case 'adjust-score': {
        const t = this.teams.get(payload.teamId)
        const delta = Math.trunc(Number(payload.delta))
        if (!t) return 'No such team'
        if (!Number.isFinite(delta)) return 'Enter a number'
        t.score += delta
        return null
      }
      case 'move-player': {
        const p = this.players.get(payload.playerId)
        if (!p) return 'No such player'
        if (payload.teamId == null || payload.teamId === '') {
          this.game?.onPlayerGone(p.id)
          this.detachFromTeam(p)
          return null
        }
        const t = this.teams.get(payload.teamId)
        if (!t) return 'No such team'
        if (p.teamId !== t.id) this.game?.onPlayerGone(p.id)
        this.attachToTeam(p, t)
        return null
      }
      case 'kick': return this.removePlayer(payload.playerId) || null
      case 'select': return inGame ? g.select(payload.cat, payload.idx) : 'No game running'
      case 'set-wager': return inGame ? g.setWager(payload.amount) : 'No game running'
      case 'open-buzzers': return inGame ? g.openBuzzers() : 'No game running'
      case 'pass': return inGame ? g.pass() : 'No game running'
      case 'tune': return inGame ? g.tuneCmd(String(payload.cmd || '')) : 'No game running'
      case 'judge': return inGame ? g.judge(!!payload.correct) : 'No game running'
      case 'nobody': return inGame ? g.nobody() : 'No game running'
      case 'back-to-board': {
        if (!inGame) return 'No game running'
        const r = g.backToBoard()
        if (r === 'end') { this.phase = 'end'; return null }
        return r
      }
      case 'set-picker': return inGame ? g.setPicker(payload.teamId) : 'No game running'
      case 'close-vote': return inGame ? g.closeVote() : 'No game running'
      case 'award-stone': return inGame ? g.awardStone(payload.playerId) : 'No game running'
      case 'auto-host': return this.auto.setEnabled(!!payload.on)
      case 'clear-stone':
        if (!STONES[payload.stone]) return 'No such stone'
        delete this.stones[payload.stone]
        return null
      default: return 'Unknown action'
    }
  }

  playerAction(p, type, payload) {
    const g = this.phase === 'game' ? this.game : null
    switch (type) {
      case 'create-team':
        if (!this.canChooseTeam(p)) return 'Teams are locked once the game starts'
        return this.createTeam(p, payload.name)
      case 'join-team': {
        if (!this.canChooseTeam(p)) return 'Teams are locked once the game starts'
        const t = this.teams.get(payload.teamId)
        if (!t) return 'That team is gone — pick another'
        this.attachToTeam(p, t)
        return null
      }
      case 'leave-team':
        if (this.phase !== 'lobby') return 'Teams are locked once the game starts'
        if (!p.teamId) return null
        this.detachFromTeam(p)
        return null
      case 'make-leader': {
        const t = p.teamId && this.teams.get(p.teamId)
        if (!t) return 'Join a team first!'
        if (t.leaderId !== p.id) return 'Only the team leader can do that'
        if (!t.memberIds.includes(payload.playerId)) return 'They need to be on your team'
        t.leaderId = payload.playerId
        return null
      }
      case 'select':
        if (!g) return 'No game running'
        if (!g.canActForPicker(p)) return "It's not your pick"
        return g.select(payload.cat, payload.idx)
      case 'wager':
        if (!g) return 'No game running'
        if (!g.canActForPicker(p)) return 'Only the picking team leader wagers'
        return g.setWager(payload.amount)
      case 'buzz':
        if (!g) return 'No game running'
        return g.buzz(p)
      case 'vote':
        if (!g) return 'No game running'
        return g.vote(p, payload.candidateId)
      case 'answer':
        if (!g) return 'No game running'
        if (!this.auto.enabled) return 'Say your answer out loud. The host is judging'
        return this.auto.submit(p, payload.text)
      default: return 'Unknown action'
    }
  }

  /** For the hub: { status, headline, standings: [{ name, score }] }, teams with members only. */
  summary() {
    const status = this.phase === 'game' ? 'in-progress' : this.phase === 'end' ? 'finished' : 'not-started'
    const standings = this.teamList().filter(t => t.memberIds.length)
      .sort((a, b) => b.score - a.score)
      .map(t => ({ name: t.name, score: t.score }))
    let headline = null
    if (status === 'finished' && standings.length) {
      const top = standings.filter(t => t.score === standings[0].score)
      const names = top.map(t => t.name)
      const who = names.length > 1 ? `${names.slice(0, -1).join(', ')} & ${names.at(-1)}` : names[0]
      headline = top[0].score <= 0 && top.length === standings.length ? 'Nobody scored' : `${who} ${top.length > 1 ? 'tie' : 'win'} with ${top[0].score}`
    }
    return { status, headline, standings }
  }

  // ---------- state sync ----------
  publicState() {
    const players = [...this.players.values()]
    return {
      title: this.title,
      code: this.code,
      phase: this.phase,
      teams: this.teamList().map(t => ({
        id: t.id,
        name: t.name,
        color: t.color,
        icon: t.icon || null,
        leaderId: t.leaderId,
        score: t.score,
        members: t.memberIds.map(id => this.players.get(id)).filter(Boolean)
          .map(m => ({ id: m.id, name: m.name, heroId: m.heroId || null, connected: m.connected })),
      })),
      players: players.map(p => ({ id: p.id, name: p.name, heroId: p.heroId || null, teamId: p.teamId, connected: p.connected })),
      questions: {
        categories: this.questions.categories.map(c => c.name),
        clueCount: this.questions.categories.reduce((n, c) => n + c.clues.length, 0),
        source: this.questions.source,
        error: this.questions.error ? 'Some questions had problems — see the GM console.' : null,
      },
      game: this.game ? this.game.publicState() : null,
      auto: this.auto.publicState(),
      stones: Object.entries(STONES).map(([stone, info]) => {
        const h = this.stones[stone]
        return { stone, color: info.color, power: info.power, holder: h ? { ...h } : null }
      }),
    }
  }

  sync() {
    saveSnapshot(this)
    const pub = this.publicState()
    for (const s of this.displays) s.emit('state', { role: 'host', ...pub })
    if (this.gms.size) {
      const gm = {
        role: 'gm',
        ...pub,
        questions: { ...pub.questions, error: this.questions.error },
        secret: this.game ? this.game.gmSecret() : { answer: null, tally: null },
      }
      for (const s of this.gms) s.emit('state', gm)
    }
    for (const p of this.players.values()) {
      if (!p.connected) continue
      const s = this.nsp.sockets.get(p.socketId)
      if (!s) continue
      const team = p.teamId && this.teams.get(p.teamId)
      s.emit('state', {
        role: 'player',
        ...pub,
        you: {
          id: p.id, name: p.name, heroId: p.heroId || null, teamId: p.teamId, isLeader: !!team && team.leaderId === p.id,
          vote: this.phase === 'game' && this.game ? this.game.playerVote(p.id) : null,
        },
      })
    }
    this.auto.plan()
    // re-sync when a pop-up card closes, so buttons that waited for it come alive
    clearTimeout(this.holdTimer)
    const hold = this.phase === 'game' ? this.game?.holdMs?.() || 0 : 0
    if (hold > 0) { this.holdTimer = setTimeout(() => this.sync(), hold + 25); this.holdTimer.unref?.() }
  }
}

export function describeQuestions(q) {
  const clues = q.categories.reduce((n, c) => n + c.clues.length, 0)
  return `${q.categories.length} categories / ${clues} clues from ${q.source}${q.error ? ` — note: ${q.error}` : ''}`
}
