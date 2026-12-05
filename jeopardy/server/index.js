import express from 'express'
import http from 'http'
import { Server } from 'socket.io'
import path from 'path'
import fs from 'fs'
import { fileURLToPath } from 'url'
import { Room, TITLE, describeQuestions } from './room.js'
import { wire } from './sockets.js'
import { flush, fileFor } from './persist.js'
import { musicDir } from '../../shared/media-files.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const PORT = Number(process.env.PORT) || 3002
const ROOM_CODE = (process.env.ROOM_CODE || 'DOOM').trim().toUpperCase()

const app = express()
const server = http.createServer(app)
const io = new Server(server, { cors: { origin: true } })

const nsp = io.of('/jeopardy')
const room = new Room(nsp, ROOM_CODE) // restores the snapshot and seeds the teams
{
  const restored = room.restored
  if (restored) console.log(`[persist] restored ${restored.players} player(s), ${restored.teams} team(s) (saved ${restored.savedAt})`)
  else console.log(`[persist] no snapshot to restore (will write to ${fileFor(room)})`)
}
wire(nsp, room)

// ---- Static client (built by `npm run fg:build`) ----
const dist = path.join(__dirname, '..', 'client', 'dist')
const indexHtml = path.join(dist, 'index.html')
app.use(express.static(dist))
app.get('/healthz', (_req, res) => res.json({ ok: true }))

// Who's logged in tonight (name + character card), for the phone hero picker.
app.get('/api/roster', (_req, res) => {
  res.set({ 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' })
  res.json({ code: room.code, players: room.roster() })
})

// ---- Festive photos: everything in client/public/photos (copied into dist on build). ----
// Pictures dropped into public/photos after a build are served too, no rebuild needed.
const photoDirs = [path.join(dist, 'photos'), path.join(__dirname, '..', 'client', 'public', 'photos')]
const PHOTO_RE = /\.(svg|jpe?g|png|gif|webp|avif)$/i
app.use('/photos', express.static(photoDirs[1]))
// Background music files and Name That Tune clips (see music/README.md).
app.use('/music', express.static(musicDir(), { fallthrough: false }))
app.get('/api/photos', (_req, res) => {
  const names = new Set()
  for (const dir of photoDirs) {
    if (fs.existsSync(dir)) for (const f of fs.readdirSync(dir)) if (PHOTO_RE.test(f)) names.add(f)
  }
  res.json([...names].sort().map(f => `/photos/${encodeURIComponent(f)}`))
})
for (const route of ['/', '/host', '/gm']) {
  app.get(route, (_req, res) => {
    if (fs.existsSync(indexHtml)) res.sendFile(indexHtml)
    else res.status(503).type('text').send('Client not built yet — run `npm run jeopardy:build`.')
  })
}

room.loadQuestions().then(q => {
  console.log(`[questions] loaded ${describeQuestions(q)}`)
  server.listen(PORT, () => {
    console.log(`${TITLE} server on :${PORT} — room code ${ROOM_CODE}`)
  })
})

for (const sig of ['SIGTERM', 'SIGINT']) {
  process.on(sig, () => { flush(); process.exit(0) })
}
