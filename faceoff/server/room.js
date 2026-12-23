import { saveSnapshot } from './persist.js'
import { loadCards } from './cards.js'
import { FaceoffGame } from './game.js'
import { heroById, cleanHeroId, FACTIONS } from '../../shared/heroes.js'

export const TITLE = (process.env.TITLE || 'Multiverse Face-Off').trim()
const NAME_MAX = 20
const MIN_PLAYERS = 2
const blank = v => v == null || v === ''
const clampWilds = v => Math.max(0, Math.min(12, Math.floor(Number(v) || 0)))
// categories dealt per game from the pool: 0 = all of them, otherwise at least 8
const clampDeal = v => { const n = Math.floor(Number(v) || 0); return n <= 0 || /^all$/i.test(String(v).trim()) ? 0 : Math.max(8, n) }
const cleanName = n => String(n || '').trim().replace(/\s+/g, ' ').slice(0, NAME_MAX)

/**
 * The one room: players (seated in join order), the card list and the game.
 * `nsp` is the Socket.IO namespace (/faceoff). `opts` (all optional, for the party hub):
 * { title, teams: [{ name, color, icon }], sheetUrl, cardsCsv, stateFile, seed, wilds,
 *   cardsPerGame (0 = the whole pool; default 100) }.
 * Without them it runs on the env vars, as standalone.
 */
export class Room {
  constructor(nsp, code, opts = {}) {
    this.nsp = nsp
    this.code = code
    this.title = String(opts.title || '').trim() || TITLE
    // display only: faction icon/color for each hero, matched by hero.faction === team.name
    this.teams = Array.isArray(opts.teams)
      ? opts.teams.filter(t => t && t.name).map(t => ({ name: String(t.name), color: t.color || FACTIONS[t.name] || null, icon: t.icon || null }))
      : Object.entries(FACTIONS).map(([name, color]) => ({ name, color, icon: null }))
    this.cardSource = { sheetUrl: opts.sheetUrl, cardsCsv: opts.cardsCsv }
    this.stateFile = opts.stateFile || null
    this.players = new Map() // id -> { id, name, connected, socketId, joinedAt }
    this.joinSeq = 0
    this.displays = new Set()
    this.gms = new Set()
    this.phase = 'lobby' // 'lobby' | 'game' | 'end'
    this.game = null // FaceoffGame
    this.cards = { cards: [], source: 'file', error: null }
    this.seed = !blank(opts.seed) ? String(opts.seed) : !blank(process.env.SEED) ? process.env.SEED : null
    this.wilds = !blank(opts.wilds) ? clampWilds(opts.wilds) : !blank(process.env.WILDS) ? clampWilds(process.env.WILDS) : 6
    const m = String(!blank(opts.matching) ? opts.matching : process.env.MATCHING || 'free').trim().toLowerCase()
    this.matching = m === 'forced' ? 'forced' : 'free'
    this.cardsPerGame = !blank(opts.cardsPerGame) ? clampDeal(opts.cardsPerGame) : !blank(process.env.CARDS_PER_GAME) ? clampDeal(process.env.CARDS_PER_GAME) : 100
    this.gamesStarted = 0
    this.rev = 0 // bumps on every sync; acks carry it so clients/tests know which state reflects their action
  }

  async loadCards() {
    this.cards = await loadCards(this.cardSource)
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
    if (heroId) {
      const holder = this.heroHolder(heroId, playerId)
      if (holder) return `${heroById(heroId).name} is already taken by ${holder.name}`
    }
    return null
  }

  /** Someone else in this room holding this hero, or null. */
  heroHolder(heroId, exceptId) {
    for (const p of this.players.values()) if (p.id !== exceptId && p.heroId === heroId) return p
    return null
  }

  addPlayer(socket, { playerId, name, heroId }) {
    let p = this.players.get(playerId)
    if (!p) {
      p = { id: playerId, name, heroId: null, connected: true, socketId: socket.id, joinedAt: ++this.joinSeq }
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

  /**
   * Hub: register a player before their phone connects (or update their name / card).
   * New players queue up in seat order like a join; during a game they get a seat at the end.
   * The hub's registration wins: anyone else here holding the same card loses it. No sync.
   */
  seedPlayer({ id, name, heroId } = {}) {
    if (!id) return
    id = String(id)
    let p = this.players.get(id)
    if (!p) {
      p = { id, name: cleanName(name) || '?', heroId: null, connected: false, socketId: null, joinedAt: ++this.joinSeq }
      this.players.set(id, p)
    } else if (cleanName(name)) {
      p.name = cleanName(name)
    }
    const hero = heroId === undefined ? undefined : cleanHeroId(heroId)
    if (hero !== undefined) {
      if (hero) for (const o of this.players.values()) if (o.id !== id && o.heroId === hero) o.heroId = null
      p.heroId = hero
    }
    if (this.phase === 'game' && this.game && !this.game.seatOf(id)) this.game.addSeat(id)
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
    const s = p.socketId && this.nsp.sockets.get(p.socketId)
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
    this.game = FaceoffGame.create({ cards: this.cards.cards, playerIds: ids, seed, wilds: this.wilds, deal: this.cardsPerGame, matching: this.matching })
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
      case 'resolve': return inGame ? g.resolve(payload.winnerId, payload.faceoffId, payload.loserId) : 'No game running'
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
      case 'concede': return g ? g.concede(p.id, payload.faceoffId, payload.winnerId) : 'No game running'
      default: return 'Unknown action'
    }
  }

  // ---------- state sync ----------
  publicState() {
    const players = [...this.players.values()].sort((a, b) => a.joinedAt - b.joinedAt)
    return {
      title: this.title,
      code: this.code,
      teams: this.teams,
      phase: this.phase,
      players: players.map(p => ({ id: p.id, name: p.name, heroId: p.heroId || null, connected: p.connected })),
      cards: {
        count: this.cards.cards.length,
        wilds: this.wilds,
        matching: this.matching,
        perGame: this.cardsPerGame && this.cardsPerGame < this.cards.cards.length ? this.cardsPerGame : this.cards.cards.length,
        source: this.cards.source,
        error: this.cards.error ? 'Some cards had problems: see the GM console.' : null,
      },
      game: this.game ? this.game.publicState(this.nameOf, this.connectedOf, this.heroOf) : null,
      standings: this.game && this.phase !== 'lobby' ? this.game.standings(this.nameOf).map(s => ({ ...s, heroId: this.heroOf(s.id) })) : [],
    }
  }

  sync() {
    saveSnapshot(this)
    this.rev++
    const pub = { rev: this.rev, ...this.publicState() }
    for (const s of this.displays) s.emit('state', { role: 'host', ...pub })
    if (this.gms.size) {
      const gm = { role: 'gm', ...pub, cards: { ...pub.cards, error: this.cards.error } }
      for (const s of this.gms) s.emit('state', gm)
    }
    for (const p of this.players.values()) {
      if (!p.connected) continue
      const s = this.nsp.sockets.get(p.socketId)
      if (!s) continue
      s.emit('state', { role: 'player', ...pub, you: { id: p.id, name: p.name, heroId: p.heroId || null } })
    }
    // re-sync when a pop-up card closes, so buttons that waited for it come alive
    clearTimeout(this.holdTimer)
    const hold = this.phase === 'game' ? this.game?.holdMs?.() || 0 : 0
    if (hold > 0) { this.holdTimer = setTimeout(() => this.sync(), hold + 25); this.holdTimer.unref?.() }
  }

  /** This room's players, for the standalone join screen (which cards are taken). */
  rosterView() {
    const players = [...this.players.values()].sort((a, b) => a.joinedAt - b.joinedAt)
    return { code: this.code, players: players.map(p => ({ id: p.id, name: p.name, heroId: p.heroId || null, connected: p.connected })) }
  }

  /** Hub: where this game stands. Face-Off standings are per player; most cards wins. */
  summary() {
    const g = this.game
    const over = this.phase === 'end' || (this.phase === 'game' && !!g?.over)
    const status = !g || this.phase === 'lobby' ? 'not-started' : over ? 'finished' : 'in-progress'
    if (status === 'not-started') return { status, headline: null, standings: [] }
    const standings = g.standings(this.nameOf).map(s => ({ name: s.name, score: s.score }))
    let headline = null
    if (status === 'finished' && standings.length) {
      const top = standings[0].score
      const cards = `${top} ${top === 1 ? 'card' : 'cards'}`
      const winners = standings.filter(s => s.score === top).map(s => s.name)
      if (top <= 0) headline = 'Nobody won a card'
      else if (winners.length === 1) headline = `${winners[0]} wins with ${cards}`
      else headline = `${winners.slice(0, -1).join(', ')} & ${winners.at(-1)} tie with ${cards}`
    }
    return { status, headline, standings }
  }
}

export function describeCards(c) {
  return `${c.cards.length} categories from ${c.source}${c.error ? ` (note: ${c.error})` : ''}`
}
