import { io } from 'socket.io-client'
import { useEffect, useState } from 'react'

// The hub's own connection (namespace '/'). Each game opens its own when it's on screen.
export const socket = io('/', { transports: ['websocket', 'polling'] })
socket.on('disconnect', reason => {
  if (reason === 'io server disconnect') setTimeout(() => socket.connect(), 500)
})

export const send = (type, payload, cb) => socket.emit('action', { type, payload }, cb)
export const hello = (msg, cb) => socket.emit('hello', msg, cb)

export function useHubState() {
  const [state, setState] = useState(null)
  useEffect(() => {
    const on = s => setState(s)
    socket.on('state', on)
    return () => socket.off('state', on)
  }, [])
  return state
}

export function useConnected() {
  const [on, setOn] = useState(socket.connected)
  useEffect(() => {
    const up = () => setOn(true)
    const down = () => setOn(false)
    socket.on('connect', up)
    socket.on('disconnect', down)
    return () => { socket.off('connect', up); socket.off('disconnect', down) }
  }, [])
  return on
}

/** hello on every (re)connect */
export function useHello(makeMsg, deps, onAck) {
  useEffect(() => {
    const go = () => { const m = makeMsg(); if (m) hello(m, res => onAck?.(res)) }
    if (socket.connected) go()
    socket.on('connect', go)
    return () => socket.off('connect', go)
  }, deps) // eslint-disable-line
}

// ---- the night's login, plus the copies each game's phone view reads ----
const KEY = 'party-player'
const GAME_KEYS = { jeopardy: 'doomsday-player', faceoff: 'faceoff-player' }

export function getIdentity() {
  try { return JSON.parse(localStorage.getItem(KEY)) } catch { return null }
}
export function saveIdentity(id) {
  try { localStorage.setItem(KEY, JSON.stringify(id)) } catch {}
}
export function clearIdentity() {
  try {
    localStorage.removeItem(KEY)
    for (const k of Object.values(GAME_KEYS)) localStorage.removeItem(k)
  } catch {}
}
/** Hand the night's login to a game before its phone view mounts, so it joins by itself. */
export function writeGameIdentity(gameId, { playerId, name, heroId }, code) {
  try { localStorage.setItem(GAME_KEYS[gameId], JSON.stringify({ playerId, name, code, heroId: heroId ?? null })) } catch {}
}
export const newPlayerId = () => (crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2) + Date.now())

export const joinUrl = () => window.location.origin.replace(/^https?:\/\//, '')
