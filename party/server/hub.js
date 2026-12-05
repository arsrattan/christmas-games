// The party hub: tonight's roster (name + character card), which game is on, and the GM's
// launcher. Each game keeps its own Room on its own Socket.IO namespace; the hub seeds every
// registered guest into every game room so phones walk straight in when the GM launches one.
import { cleanHeroId, heroById, heroLabel } from '../../shared/heroes.js'

const nameKey = s => String(s || '').trim().toLowerCase()

export class Hub {
  /**
   * nsp: the hub's Socket.IO namespace ('/'). config: from loadConfig().
   * games: { [id]: { room } }, where room has seedPlayer / removePlayer / summary / sync.
   */
  constructor(nsp, config, games) {
    this.nsp = nsp
    this.config = config
    this.code = config.roomCode
    this.games = games
    this.players = new Map() // id -> { id, name, heroId, joinedAt, sockets:Set }
    this.activeGame = null
    this.launchedAt = null
    this.rev = 0
    this.onChange = null // persistence hook
    this.music = { on: true, volume: config.music?.volume ?? 0.3 } // the GM can mute it or turn it down tonight
  }

  // ---- roster ----
  nameTaken(name, exceptId) {
    const k = nameKey(name)
    for (const p of this.players.values()) if (p.id !== exceptId && nameKey(p.name) === k) return p
    return null
  }

  heroHolder(heroId, exceptId) {
    if (!heroId) return null
    for (const p of this.players.values()) if (p.id !== exceptId && p.heroId === heroId) return p
    return null
  }

  /** Validate a registration; returns an error string or null. */
  checkRegister({ code, playerId, name, heroId }) {
    if (String(code || '').trim().toUpperCase() !== this.code) return 'Wrong room code. Check the TV!'
    if (!playerId || typeof playerId !== 'string' || playerId.length > 80) return 'Something went wrong. Reload the page.'
    if (!cleanName(name)) return 'Type your name'
    if (this.nameTaken(cleanName(name), playerId)) return 'Someone already has that name. Add an initial!'
    if (heroId !== null && cleanHeroId(heroId) === undefined) return "That character isn't in tonight's deck"
    const holder = this.heroHolder(heroId, playerId)
    if (holder) return `${heroLabel(heroId)} is already taken by ${holder.name}`
    return null
  }

  /** Create or update a guest, then copy them into every game room. */
  register(socket, { playerId, name, heroId }) {
    let p = this.players.get(playerId)
    if (!p) {
      p = { id: playerId, name: '', heroId: null, joinedAt: Date.now(), sockets: new Set() }
      this.players.set(playerId, p)
    }
    p.name = cleanName(name)
    p.heroId = heroId ? cleanHeroId(heroId) : null
    if (socket) {
      p.sockets.add(socket.id)
      socket.data.playerId = playerId
    }
    this.seedGames(p)
    return p
  }

  seedGames(p) {
    for (const g of Object.values(this.games)) {
      try { g.room.seedPlayer({ id: p.id, name: p.name, heroId: p.heroId }); g.room.sync() } catch (e) { console.error(`[hub] seed ${p.name} into ${g.id}:`, e) }
    }
  }

  dropSocket(socket) {
    const id = socket.data.playerId
    const p = id && this.players.get(id)
    if (p) { p.sockets.delete(socket.id); this.sync() }
  }

  kick(playerId) {
    const p = this.players.get(playerId)
    if (!p) return 'No such player'
    this.players.delete(playerId)
    for (const g of Object.values(this.games)) {
      try { g.room.removePlayer(playerId); g.room.sync() } catch (e) { console.error(`[hub] remove from ${g.id}:`, e) }
    }
    for (const sid of p.sockets) {
      const s = this.nsp.sockets.get(sid)
      if (s) { s.emit('kicked'); s.data.playerId = null }
    }
    return null
  }

  // ---- games ----
  launch(gameId) {
    const g = this.config.games.find(x => x.id === gameId)
    if (!g || !g.enabled || !this.games[gameId]) return 'That game is not available'
    // everyone registered goes in, even if they were added while another game was on
    for (const p of this.players.values()) {
      try { this.games[gameId].room.seedPlayer({ id: p.id, name: p.name, heroId: p.heroId }) } catch (e) { console.error(e) }
    }
    this.games[gameId].room.sync()
    this.activeGame = gameId
    this.launchedAt = Date.now()
    return null
  }

  backToLobby() {
    this.activeGame = null
    this.launchedAt = Date.now()
  }

  // ---- state ----
  gameList() {
    return this.config.games.filter(g => g.enabled && this.games[g.id]).map(g => {
      let summary = { status: 'not-started', headline: null, standings: [] }
      try { summary = this.games[g.id].room.summary() || summary } catch (e) { console.error(`[hub] summary ${g.id}:`, e) }
      return { id: g.id, title: g.title, ...summary }
    })
  }

  publicState() {
    const teams = this.config.teams
    const players = [...this.players.values()]
      .sort((a, b) => a.joinedAt - b.joinedAt)
      .map(p => {
        const hero = heroById(p.heroId)
        const team = hero && teams.find(t => t.name === hero.faction)
        return { id: p.id, name: p.name, heroId: p.heroId, team: team ? team.name : null, connected: p.sockets.size > 0 }
      })
    return {
      rev: this.rev,
      code: this.code,
      title: this.config.title,
      activeGame: this.activeGame,
      launchedAt: this.launchedAt,
      games: this.gameList(),
      teams,
      players,
      music: { on: this.music.on, volume: this.music.volume, scenes: this.config.music?.scenes || {} },
    }
  }

  sync() {
    this.rev++
    const s = this.publicState()
    for (const socket of this.nsp.sockets.values()) {
      const role = socket.data.role
      if (!role) continue
      const out = role === 'gm' ? { ...s, warnings: this.config.warnings } : s
      const me = socket.data.playerId && this.players.get(socket.data.playerId)
      socket.emit('state', role === 'player' ? { ...out, you: me ? { id: me.id, name: me.name, heroId: me.heroId } : null } : out)
    }
    this.onChange?.()
  }

  // ---- actions ----
  gmAction(type, payload = {}) {
    switch (type) {
      case 'launch': return this.launch(String(payload.game || ''))
      case 'lobby': this.backToLobby(); return null
      case 'kick': return this.kick(String(payload.playerId || ''))
      case 'clear-hero': {
        const p = this.players.get(String(payload.playerId || ''))
        if (!p) return 'No such player'
        p.heroId = null
        this.seedGames(p)
        return null
      }
      case 'rename': {
        const p = this.players.get(String(payload.playerId || ''))
        const name = cleanName(payload.name)
        if (!p) return 'No such player'
        if (!name) return 'Name required'
        if (this.nameTaken(name, p.id)) return 'That name is taken'
        p.name = name
        this.seedGames(p)
        return null
      }
      case 'music': {
        if (payload.on !== undefined) this.music.on = !!payload.on
        if (payload.volume !== undefined) {
          const v = Number(payload.volume)
          if (!Number.isFinite(v)) return 'Volume should be a number'
          this.music.volume = Math.round(Math.max(0, Math.min(1, v)) * 100) / 100
        }
        return null
      }
      case 'reset-night': {
        // forget every guest (games keep their own state; reset those from their GM screens)
        for (const id of [...this.players.keys()]) this.kick(id)
        this.activeGame = null
        return null
      }
      default: return 'Unknown action'
    }
  }

  // ---- persistence ----
  toJSON() {
    return {
      activeGame: this.activeGame,
      music: this.music,
      players: [...this.players.values()].map(({ id, name, heroId, joinedAt }) => ({ id, name, heroId, joinedAt })),
    }
  }

  restore(snap) {
    if (!snap || !Array.isArray(snap.players)) return 0
    for (const p of snap.players) {
      if (!p?.id || !cleanName(p.name)) continue
      const heroId = cleanHeroId(p.heroId) || null
      this.players.set(p.id, { id: p.id, name: cleanName(p.name), heroId, joinedAt: Number(p.joinedAt) || Date.now(), sockets: new Set() })
    }
    if (snap.music && typeof snap.music === 'object') {
      this.music.on = snap.music.on !== false
      if (Number.isFinite(snap.music.volume)) this.music.volume = Math.max(0, Math.min(1, snap.music.volume))
    }
    if (snap.activeGame && this.games[snap.activeGame] && this.config.games.find(g => g.id === snap.activeGame && g.enabled)) this.activeGame = snap.activeGame
    return this.players.size
  }
}

export function cleanName(name) {
  return String(name || '').trim().replace(/\s+/g, ' ').slice(0, 20)
}
