import fs from 'fs'
import path from 'path'
import { REPO_ROOT } from './questions.js'
import { cleanHeroId } from '../../shared/heroes.js'

// Crash insurance: players, teams and team scores are snapshotted (debounced, atomic rename)
// on every sync and restored on boot, so a restart mid-game keeps the scoreboard. The board /
// clue in play is NOT saved — the GM starts a fresh game after a restart.
// Path: room.stateFile, else STATE_FILE (relative paths resolve from the repo root), default
// jeopardy/.data/state.json.

const FILE = path.resolve(REPO_ROOT, process.env.STATE_FILE || path.join('jeopardy', '.data', 'state.json'))
const DEBOUNCE_MS = 250
const VERSION = 1

const pending = new Map() // room -> timer
let warned = false

/** The snapshot path for a room: its own stateFile if set, else the env/default one. */
export const fileFor = room => (room?.stateFile ? path.resolve(REPO_ROOT, room.stateFile) : FILE)

function snapshotOf(room) {
  return {
    version: VERSION,
    savedAt: new Date().toISOString(),
    code: room.code,
    colorIndex: room.colorIndex,
    teams: [...room.teams.values()].map(t => ({
      id: t.id, name: t.name, color: t.color, icon: t.icon || null, leaderId: t.leaderId, score: t.score, memberIds: [...t.memberIds], seeded: !!t.seeded,
    })),
    stones: { ...room.stones },
    players: [...room.players.values()].map(p => ({ id: p.id, name: p.name, heroId: p.heroId || null, teamId: p.teamId || null })),
  }
}

function writeNow(room) {
  const file = fileFor(room)
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true })
    const tmp = `${file}.${process.pid}.tmp`
    fs.writeFileSync(tmp, JSON.stringify(snapshotOf(room)))
    fs.renameSync(tmp, file)
  } catch (e) {
    if (!warned) { warned = true; console.error(`[persist] cannot write snapshot ${file}:`, e.message) }
  }
}

/** Debounced (trailing) snapshot — called from Room.sync(). */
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

/** Restore players/teams/scores into a fresh room. Returns { players, teams, savedAt } or null. */
export function loadSnapshot(room) {
  const file = fileFor(room)
  let snap
  try {
    if (!fs.existsSync(file)) return null
    snap = JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch (e) {
    console.error(`[persist] ignoring unreadable snapshot ${file}:`, e.message)
    return null
  }
  if (!snap || !Array.isArray(snap.players) || !Array.isArray(snap.teams) || typeof snap.code !== 'string') {
    console.error(`[persist] ignoring ${file}: not a snapshot`)
    return null
  }
  if (snap.code.toUpperCase() !== room.code) {
    console.error(`[persist] ignoring ${file}: it is for room ${snap.code}, this server is ${room.code}`)
    return null
  }
  for (const p of snap.players) {
    if (!p || typeof p.id !== 'string' || typeof p.name !== 'string') continue
    const heroId = cleanHeroId(p.heroId) || null
    room.players.set(p.id, { id: p.id, name: p.name.slice(0, 20), heroId: room.heroHolder(heroId, p.id) ? null : heroId, teamId: null, connected: false, socketId: null })
  }
  for (const t of snap.teams) {
    if (!t || typeof t.id !== 'string' || typeof t.name !== 'string') continue
    const memberIds = (Array.isArray(t.memberIds) ? t.memberIds : []).filter(id => room.players.has(id))
    if (!memberIds.length && !t.seeded) continue
    const team = {
      id: t.id,
      name: t.name.slice(0, 24),
      color: typeof t.color === 'string' ? t.color : '#c8423f',
      icon: typeof t.icon === 'string' ? t.icon : null,
      leaderId: memberIds.includes(t.leaderId) ? t.leaderId : (memberIds[0] || null),
      score: Number(t.score) || 0,
      memberIds,
      seeded: !!t.seeded,
    }
    room.teams.set(team.id, team)
    for (const id of memberIds) room.players.get(id).teamId = team.id
  }
  if (snap.stones && typeof snap.stones === 'object') {
    for (const [k, v] of Object.entries(snap.stones)) {
      if (v && typeof v.playerId === 'string' && typeof v.name === 'string') room.stones[k] = { playerId: v.playerId, name: v.name, teamId: v.teamId || null }
    }
  }
  room.colorIndex = Number.isInteger(snap.colorIndex) ? snap.colorIndex : room.teams.size
  return { players: room.players.size, teams: room.teams.size, savedAt: snap.savedAt }
}

export const snapshotFile = FILE
