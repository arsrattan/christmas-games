import { io } from 'socket.io-client'
import { useEffect, useState } from 'react'

export const socket = io('/jeopardy', { transports: ['websocket', 'polling'] })

// A server-side disconnect (e.g. the GM removed this phone) does not auto-reconnect in
// socket.io — reconnect so the phone can join again (or re-hello as host/GM).
socket.on('disconnect', reason => {
  if (reason === 'io server disconnect') setTimeout(() => socket.connect(), 500)
})

const KEY = 'doomsday-player'

/** Send a game action. cb receives {ok:true} or {error}. */
export function send(type, payload, cb) {
  socket.emit('action', { type, payload }, cb)
}

export function hello(msg, cb) {
  socket.emit('hello', msg, cb)
}

/** Subscribe to server state snapshots. */
export function useRoomState() {
  const [state, setState] = useState(null)
  useEffect(() => {
    const onState = s => setState(s)
    socket.on('state', onState)
    return () => socket.off('state', onState)
  }, [])
  return state
}

/** Re-run the hello handshake on every (re)connect. onError gets the server's rejection message. */
export function useHello(makeMsg, deps = [], onError) {
  useEffect(() => {
    const doHello = () => {
      const msg = makeMsg()
      if (msg) hello(msg, res => { if (res?.error) onError?.(res.error) })
    }
    if (socket.connected) doHello()
    socket.on('connect', doHello)
    return () => socket.off('connect', doHello)
  }, deps) // eslint-disable-line
}

/** Track whether the socket is currently connected. */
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

export function getIdentity() {
  try { return JSON.parse(localStorage.getItem(KEY)) } catch { return null }
}

export function saveIdentity(id) {
  try { localStorage.setItem(KEY, JSON.stringify(id)) } catch {}
}

export function clearIdentity() {
  try { localStorage.removeItem(KEY) } catch {}
}

export function newPlayerId() {
  return crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2) + Date.now()
}
