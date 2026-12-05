import express from 'express'
import http from 'http'
import { Server } from 'socket.io'
import path from 'path'
import fs from 'fs'
import { fileURLToPath } from 'url'
import { Room, TITLE, describeCards } from './room.js'
import { loadSnapshot, flush, snapshotFile } from './persist.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const PORT = Number(process.env.PORT) || 3003
const ROOM_CODE = (process.env.ROOM_CODE || 'FACE').trim().toUpperCase()

const app = express()
const server = http.createServer(app)
const io = new Server(server, { cors: { origin: true } })

const room = new Room(io, ROOM_CODE)
{
  const restored = loadSnapshot(room)
  if (restored) console.log(`[persist] restored ${restored.players} player(s), ${restored.game} (saved ${restored.savedAt})`)
  else console.log(`[persist] no snapshot to restore (will write to ${snapshotFile})`)
}

// ---- Static client (built by `npm run faceoff:build`) ----
const dist = path.join(__dirname, '..', 'client', 'dist')
const indexHtml = path.join(dist, 'index.html')
app.use(express.static(dist))
app.get('/healthz', (_req, res) => res.json({ ok: true }))
for (const route of ['/', '/host', '/gm']) {
  app.get(route, (_req, res) => {
    if (fs.existsSync(indexHtml)) res.sendFile(indexHtml)
    else res.status(503).type('text').send('Client not built yet: run `npm run faceoff:build`.')
  })
}

io.on('connection', socket => {
  socket.on('hello', (msg, ack) => {
    try {
      const { role } = msg || {}
      if (role === 'host') room.addDisplay(socket)
      else if (role === 'gm') room.addGM(socket)
      else if (role === 'player') {
        const { code, playerId, name } = msg
        if (String(code || '').trim().toUpperCase() !== room.code) return ack?.({ error: 'Wrong room code: ask the host!' })
        if (!playerId || !String(name || '').trim()) return ack?.({ error: 'Name required' })
        const clean = String(name).trim().replace(/\s+/g, ' ').slice(0, 20)
        if (room.nameTaken(clean, playerId)) return ack?.({ error: 'That name is already taken: pick another!' })
        room.addPlayer(socket, { playerId: String(playerId), name: clean })
      } else return ack?.({ error: 'Unknown role' })
      ack?.({ ok: true, code: room.code })
      room.sync()
    } catch (e) {
      console.error('hello error', e)
      ack?.({ error: 'Server error' })
    }
  })

  socket.on('action', (msg, ack) => {
    Promise.resolve()
      .then(() => room.handleAction(socket, msg || {}, ack))
      .catch(e => {
        console.error('action error', msg?.type, e)
        ack?.({ error: 'Server error' })
      })
  })

  socket.on('disconnect', () => room.dropSocket(socket))
})

room.loadCards().then(c => {
  console.log(`[cards] loaded ${describeCards(c)}`)
  server.listen(PORT, () => {
    console.log(`${TITLE} server on :${PORT}, room code ${ROOM_CODE}`)
  })
})

for (const sig of ['SIGTERM', 'SIGINT']) {
  process.on(sig, () => { flush(); process.exit(0) })
}
