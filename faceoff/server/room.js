import { saveSnapshot } from './persist.js'
import { loadCards } from './cards.js'
import { FaceoffGame } from './game.js'
import { RosterImport } from './roster.js'
import { heroById } from '../../shared/heroes.js'

export const TITLE = (process.env.TITLE || 'Multiverse Face-Off').trim()
const NAME_MAX = 20
const MIN_PLAYERS = 2

/** The one room: players (seated in join order), the card list and the game. */
export class Room {
  constructor(io, code) {
    this.io = io
    this.code = code
    this.players = new Map() // id -> { id, name, connected, socketId, joinedAt }
    this.joinSeq = 0
    this.displays = new Set()
    this.gms = new Set()
    this.phase = 'lobby' // 'lobby' | 'game' | 'end'
    this.game = null // FaceoffGame
    this.cards = { cards: [], source: 'file', error: null }
    this.seed = process.env.SEED != null && process.env.SEED !== '' ? process.env.SEED : null
    this.wilds = process.env.WILDS != null && process.env.WILDS !== '' ? Math.max(0, Math.min(12, Math.floor(Number(process.env.WILDS) || 0))) : 6
    this.gamesStarted = 0
    this.rev = 0 // bumps on every sync; acks carry it so clients/tests know which state reflects their action
    this.roster = new RosterImport(process.env.ROSTER_URL)
    this.roster.onChange = () => this.sync()
  }

  async loadCards() {
    this.cards = await loadCards()
    return this.cards
  }

  // ---------- membership ----------
  addDisplay(socket) { this.displays.add(socket); socket.data.role = 'host' }
  addGM(socket) { this.gms.add(socket); socket.data.role = 'gm' }

  /**
   * Who can join, and as whom: a name, and a character card (heroId, or null for no card).
   * `heroId` undefined means "keep what you had" (a phone re-joining). Returns an error or null.
   */
  checkJoin(playerId, name, heroId) {
    if (this.nameTaken(name, playerId)) return 'That name is already taken: pick another!'
    const tonight = [...this.roster.entries.values()].find(e => e.id !== playerId && e.name.trim().toLowerCase() === name.trim().toLowerCase())
    if (tonight && !this.players.has(tonight.id)) return `${tonight.name} is already on tonight's roster: tap your name instead.`
    if (heroId) {
      const holder = this.heroHolder(heroId, playerId)
      if (holder) return `${heroById(heroId).name} is already taken by ${holder.name}`
    }
    return null
  }

  /** Someone else (in this room, or on tonight's roster) holding this hero, or null. */
  heroHolder(heroId, exceptId) {
    for (const p of this.players.values()) if (p.id !== exceptId && p.heroId === heroId) return p
    // a roster entry only counts until that person joins here; after that their local record wins
    for (const e of this.roster.entries.values()) if (e.id !== exceptId && !this.players.has(e.id) && e.heroId === heroId) return e
    return null
  }

  addPlayer(socket, { playerId, name, heroId }) {
    let p = this.players.get(playerId)
    if (!p) {
      // first time in Face-Off: an id from tonight's roster brings its hero along
      const known = this.roster.entries.get(playerId)
      p = { id: playerId, name, heroId: known?.heroId || null, connected: true, socketId: socket.id, joinedAt: ++this.joinSeq }
      this.players.set(playerId, p)
      // Late joiners get a seat at the end of the rotation.
      if (this.phase === 'game' && this.game) this.game.addSeat(playerId)
    }
    p.name = name.slice(0, NAME_MAX)
    if (heroId !== undefined) p.heroId = heroId
    p.connected = true
    p.socketId = socket.id
    socket.data.role = 'player'
    socket.data.playerId = playerId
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
    this.game?.removeSeat(playerId)
    this.players.delete(playerId)
    const s = p.socketId && this.io.sockets.sockets.get(p.socketId)
    if (s) {
      s.data.playerId = null
      s.emit('kicked')
      s.disconnect(true)
    }
    this.checkEnd()
    return null
  }

  seatOrder() {
    return [...this.players.values()].sort((a, b) => a.joinedAt - b.joinedAt).map(p => p.id)
  }

  nameOf = id => this.players.get(id)?.name || '?'
  heroOf = id => this.players.get(id)?.heroId || null
  connectedOf = id => !!this.players.get(id)?.connected

  // ---------- game lifecycle ----------
  startGame() {
    if (this.phase === 'game') return 'A game is already running'
    const ids = this.seatOrder()
    if (ids.length < MIN_PLAYERS) return `Need at least ${MIN_PLAYERS} players`
    if (this.cards.cards.length < 8) return 'Not enough cards loaded: check the cards sheet'
    // SEED gives a repeatable deck; a second game in the same run gets a different (but still repeatable) shuffle.
    const seed = this.seed != null ? `${this.seed}${this.gamesStarted ? `-${this.gamesStarted}` : ''}` : null
    this.gamesStarted++
    this.game = FaceoffGame.create({ cards: this.cards.cards, playerIds: ids, seed, wilds: this.wilds })
    this.phase = 'game'
    return null
  }

  resetToLobby() {
    this.game = null
    this.phase = 'lobby'
  }

  checkEnd() {
    if (this.phase === 'game' && this.game?.over) this.phase = 'end'
  }

  // ---------- actions ----------
  async handleAction(socket, { type, payload }, ack) {
    const role = socket.data.role
    const reply = err => {
      if (!err) this.checkEnd()
      this.sync()
      ack?.(err ? { error: err, rev: this.rev } : { ok: true, rev: this.rev })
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
      case 'reload-cards':
        if (this.phase !== 'lobby') return 'Reload cards from the lobby'
        await this.loadCards()
        console.log(`[cards] reloaded ${describeCards(this.cards)}`)
        return this.cards.cards.length ? null : (this.cards.error || 'No cards loaded')
      case 'kick': return this.removePlayer(payload.playerId)
      case 'refresh-roster':
        if (!this.roster.enabled) return 'No ROSTER_URL set: Face-Off is running on its own roster'
        await this.roster.refresh()
        return this.roster.error
      case 'clear-hero': {
        const p = this.players.get(payload.playerId)
        if (!p) return 'No such player'
        p.heroId = null
        return null
      }
      case 'adjust':
        if (!g) return 'No game running'
        return g.adjust(payload.playerId, payload.delta)
      case 'pause': return inGame ? g.setPaused(true) : 'No game running'
      case 'resume': return inGame ? g.setPaused(false) : 'No game running'
      case 'resolve': return inGame ? g.resolve(payload.winnerId, payload.faceoffId) : 'No game running'
      case 'skip': return inGame ? g.skip(payload.faceoffId) : 'No game running'
      case 'undo': {
        // Undo can also take back the result that ended the game.
        if (this.phase === 'end' && g?.over && g.history.length) {
          const err = g.undo()
          if (!err) this.phase = 'game'
          return err
        }
        return inGame ? g.undo() : 'No game running'
      }
      case 'flip-for': {
        if (!inGame) return 'No game running'
        if (g.paused) return 'Resume the game first'
        return g.flip(g.turnPlayerId)
      }
      default: return 'Unknown action'
    }
  }

  playerAction(p, type, payload) {
    const g = this.phase === 'game' ? this.game : null
    switch (type) {
      case 'flip': return g ? g.flip(p.id) : 'No game running'
      case 'concede': return g ? g.concede(p.id, payload.faceoffId) : 'No game running'
      default: return 'Unknown action'
    }
  }

  // ---------- state sync ----------
  publicState() {
    const players = [...this.players.values()].sort((a, b) => a.joinedAt - b.joinedAt)
    return {
      title: TITLE,
      code: this.code,
      phase: this.phase,
      players: players.map(p => ({ id: p.id, name: p.name, heroId: p.heroId || null, connected: p.connected })),
      cards: {
        count: this.cards.cards.length,
        wilds: this.wilds,
        source: this.cards.source,
        error: this.cards.error ? 'Some cards had problems: see the GM console.' : null,
      },
      game: this.game ? this.game.publicState(this.nameOf, this.connectedOf, this.heroOf) : null,
      standings: this.game && this.phase !== 'lobby' ? this.game.standings(this.nameOf).map(s => ({ ...s, heroId: this.heroOf(s.id) })) : [],
      roster: { ...this.roster.status(), error: this.roster.error ? 'Tonight\'s roster is unreachable: see the GM console.' : null },
    }
  }

  sync() {
    saveSnapshot(this)
    this.rev++
    const pub = { rev: this.rev, ...this.publicState() }
    for (const s of this.displays) s.emit('state', { role: 'host', ...pub })
    if (this.gms.size) {
      const gm = { role: 'gm', ...pub, cards: { ...pub.cards, error: this.cards.error }, roster: this.roster.status() }
      for (const s of this.gms) s.emit('state', gm)
    }
    for (const p of this.players.values()) {
      if (!p.connected) continue
      const s = this.io.sockets.sockets.get(p.socketId)
      if (!s) continue
      s.emit('state', { role: 'player', ...pub, you: { id: p.id, name: p.name, heroId: p.heroId || null } })
    }
  }

  /** Everyone a phone can log in as: tonight's roster plus anyone who joined here directly. */
  rosterView() {
    const out = new Map()
    for (const e of this.roster.entries.values()) out.set(e.id, { id: e.id, name: e.name, heroId: e.heroId, here: false, connected: false })
    for (const p of [...this.players.values()].sort((a, b) => a.joinedAt - b.joinedAt)) {
      out.set(p.id, { id: p.id, name: p.name, heroId: p.heroId || null, here: true, connected: p.connected })
    }
    return { code: this.code, source: this.roster.enabled ? 'jeopardy' : 'local', players: [...out.values()] }
  }
}

export function describeCards(c) {
  return `${c.cards.length} categories from ${c.source}${c.error ? ` (note: ${c.error})` : ''}`
}
