import express from 'express'
import http from 'http'
import { Server } from 'socket.io'
import path from 'path'
import fs from 'fs'
import { fileURLToPath } from 'url'
import { Room, describeCards } from './room.js'
import { wire } from './sockets.js'
import { loadSnapshot, flush, snapshotPath } from './persist.js'

// Standalone server. Inside the party hub, the hub builds the Room and wires /faceoff itself.
const __dirname = path.dirname(fileURLToPath(import.meta.url))
const PORT = Number(process.env.PORT) || 3003
const ROOM_CODE = (process.env.ROOM_CODE || 'FACE').trim().toUpperCase()

const app = express()
const server = http.createServer(app)
const io = new Server(server, { cors: { origin: true } })
const nsp = io.of('/faceoff')

const room = new Room(nsp, ROOM_CODE)
{
  const restored = loadSnapshot(room)
  if (restored) console.log(`[persist] restored ${restored.players} player(s), ${restored.game} (saved ${restored.savedAt})`)
  else console.log(`[persist] no snapshot to restore (will write to ${snapshotPath(room)})`)
}

// ---- Static client (built by `npm run faceoff:build`) ----
const dist = path.join(__dirname, '..', 'client', 'dist')
const indexHtml = path.join(dist, 'index.html')
app.use(express.static(dist))
app.get('/healthz', (_req, res) => res.json({ ok: true }))
// This room's players, so the join screen can hide cards that are already taken.
app.get('/api/roster', (_req, res) => {
  res.set('Cache-Control', 'no-store').set('Access-Control-Allow-Origin', '*').json(room.rosterView())
})
for (const route of ['/', '/host', '/gm']) {
  app.get(route, (_req, res) => {
    if (fs.existsSync(indexHtml)) res.sendFile(indexHtml)
    else res.status(503).type('text').send('Client not built yet: run `npm run faceoff:build`.')
  })
}

wire(nsp, room)

room.loadCards().then(c => {
  console.log(`[cards] loaded ${describeCards(c)}`)
  server.listen(PORT, () => {
    console.log(`${room.title} server on :${PORT}, room code ${ROOM_CODE}`)
  })
})

for (const sig of ['SIGTERM', 'SIGINT']) {
  process.on(sig, () => { flush(); process.exit(0) })
}
