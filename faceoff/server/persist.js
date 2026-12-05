import fs from 'fs'
import path from 'path'
import { REPO_ROOT } from './cards.js'
import { FaceoffGame } from './game.js'
import { cleanHeroId } from '../../shared/heroes.js'

// Crash insurance: players (in seat order) and the whole game (deck, piles, won cards) are
// snapshotted (debounced, atomic rename) on every sync and restored on boot. A restored game
// comes back PAUSED so the GM can resume once phones have reconnected. The file stays on the
// server; the deck in it is never sent to a client.
// Path: room.stateFile (hub option) or STATE_FILE (relative paths resolve from the repo root),
// default faceoff/.data/state.json.

const DEFAULT_FILE = process.env.STATE_FILE || path.join('faceoff', '.data', 'state.json')
const DEBOUNCE_MS = 250
const VERSION = 1

const pending = new Map() // room -> timer
const warned = new Set() // files we already complained about

/** Where this room's snapshot lives. */
export const snapshotPath = room => path.resolve(REPO_ROOT, room?.stateFile || DEFAULT_FILE)

function snapshotOf(room) {
  return {
    version: VERSION,
    savedAt: new Date().toISOString(),
    code: room.code,
    phase: room.phase,
    joinSeq: room.joinSeq,
    gamesStarted: room.gamesStarted,
    rev: room.rev,
    players: [...room.players.values()].map(p => ({ id: p.id, name: p.name, heroId: p.heroId || null, joinedAt: p.joinedAt })),
    game: room.game ? room.game.toJSON() : null,
  }
}

function writeNow(room) {
  const FILE = snapshotPath(room)
  try {
    fs.mkdirSync(path.dirname(FILE), { recursive: true })
    const tmp = `${FILE}.${process.pid}.tmp`
    fs.writeFileSync(tmp, JSON.stringify(snapshotOf(room)))
    fs.renameSync(tmp, FILE)
  } catch (e) {
    if (!warned.has(FILE)) { warned.add(FILE); console.error(`[persist] cannot write snapshot ${FILE}:`, e.message) }
  }
}

/** Debounced (trailing) snapshot, called from Room.sync(). */
export function saveSnapshot(room) {
  if (pending.has(room)) return
  const t = setTimeout(() => { pending.delete(room); writeNow(room) }, DEBOUNCE_MS)
  t.unref?.()
  pending.set(room, t)
}

/** Write any pending snapshots synchronously (SIGTERM / SIGINT). */
export function flush() {
  for (const [room, t] of pending) {
    clearTimeout(t)
    pending.delete(room)
    writeNow(room)
  }
}

/** Restore players and the game into a fresh room. Returns a summary or null. */
export function loadSnapshot(room) {
  const FILE = snapshotPath(room)
  let snap
  try {
    if (!fs.existsSync(FILE)) return null
    snap = JSON.parse(fs.readFileSync(FILE, 'utf8'))
  } catch (e) {
    console.error(`[persist] ignoring unreadable snapshot ${FILE}:`, e.message)
    return null
  }
  if (!snap || !Array.isArray(snap.players) || typeof snap.code !== 'string') {
    console.error(`[persist] ignoring ${FILE}: not a snapshot`)
    return null
  }
  if (snap.code.toUpperCase() !== room.code) {
    console.error(`[persist] ignoring ${FILE}: it is for room ${snap.code}, this server is ${room.code}`)
    return null
  }
  let seq = 0
  for (const p of snap.players) {
    if (!p || typeof p.id !== 'string' || typeof p.name !== 'string') continue
    const joinedAt = Number.isInteger(p.joinedAt) ? p.joinedAt : ++seq
    room.players.set(p.id, { id: p.id, name: p.name.slice(0, 20), heroId: cleanHeroId(p.heroId) || null, connected: false, socketId: null, joinedAt })
  }
  room.joinSeq = Math.max(Number(snap.joinSeq) || 0, ...[...room.players.values()].map(p => p.joinedAt), 0)
  room.gamesStarted = Number(snap.gamesStarted) || 0
  room.rev = Number(snap.rev) || 0 // keep counting up so clients never see the revision go backwards
  let gameNote = 'no game'
  if (snap.game && (snap.phase === 'game' || snap.phase === 'end')) {
    try {
      const g = FaceoffGame.restore(snap.game)
      // seats whose player vanished from the snapshot can't be shown: drop them
      for (const s of [...g.seats]) if (!room.players.has(s.playerId)) g.removeSeat(s.playerId)
      if (snap.phase === 'game') g.paused = true
      room.game = g
      room.phase = snap.phase
      gameNote = `${snap.phase === 'game' ? 'game in progress (paused)' : 'finished game'}, ${g.deck.length} cards left in the deck`
    } catch (e) {
      console.error('[persist] could not restore the game, back to the lobby:', e.message)
    }
  }
  return { players: room.players.size, game: gameNote, savedAt: snap.savedAt }
}
