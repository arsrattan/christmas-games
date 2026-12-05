import express from 'express'
import http from 'http'
import { Server } from 'socket.io'
import path from 'path'
import fs from 'fs'
import { fileURLToPath } from 'url'
import { Room, TITLE, describeQuestions } from './room.js'
import { loadSnapshot, flush, snapshotFile } from './persist.js'
import { cleanHeroId, heroLabel } from '../../shared/heroes.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const PORT = Number(process.env.PORT) || 3002
const ROOM_CODE = (process.env.ROOM_CODE || 'DOOM').trim().toUpperCase()

const app = express()
const server = http.createServer(app)
const io = new Server(server, { cors: { origin: true } })

const room = new Room(io, ROOM_CODE)
{
  const restored = loadSnapshot(room)
  if (restored) console.log(`[persist] restored ${restored.players} player(s), ${restored.teams} team(s) (saved ${restored.savedAt})`)
  else console.log(`[persist] no snapshot to restore (will write to ${snapshotFile})`)
  room.seedTeams()
}

// ---- Static client (built by `npm run fg:build`) ----
const dist = path.join(__dirname, '..', 'client', 'dist')
const indexHtml = path.join(dist, 'index.html')
app.use(express.static(dist))
app.get('/healthz', (_req, res) => res.json({ ok: true }))

// Who's logged in tonight (name + character card), for the phone hero picker and for Face-Off.
app.get('/api/roster', (_req, res) => {
  res.set({ 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' })
  res.json({ code: room.code, players: room.roster() })
})

// ---- Festive photos: everything in client/public/photos (copied into dist on build). ----
// Pictures dropped into public/photos after a build are served too, no rebuild needed.
const photoDirs = [path.join(dist, 'photos'), path.join(__dirname, '..', 'client', 'public', 'photos')]
const PHOTO_RE = /\.(svg|jpe?g|png|gif|webp|avif)$/i
app.use('/photos', express.static(photoDirs[1]))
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

io.on('connection', socket => {
  socket.on('hello', (msg, ack) => {
    try {
      const { role } = msg || {}
      if (role === 'host') room.addDisplay(socket)
      else if (role === 'gm') room.addGM(socket)
      else if (role === 'player') {
        const { code, playerId, name } = msg
        if (String(code || '').trim().toUpperCase() !== room.code) return ack?.({ error: 'Wrong room code — ask the host!' })
        if (!playerId || !String(name || '').trim()) return ack?.({ error: 'Name required' })
        const clean = String(name).trim().replace(/\s+/g, ' ').slice(0, 20)
        if (room.nameTaken(clean, playerId)) return ack?.({ error: 'That name is already taken — pick another!' })
        // Only touch the stored hero when the phone sent the key (old phones re-hello without it).
        const hero = {}
        if (Object.hasOwn(msg, 'heroId')) {
          const heroId = cleanHeroId(msg.heroId)
          if (heroId === undefined) return ack?.({ error: "That character isn't in tonight's deck" })
          const holder = room.heroHolder(heroId, String(playerId))
          if (holder) return ack?.({ error: `${heroLabel(heroId)} is already taken by ${holder.name}` })
          hero.heroId = heroId
        }
        room.addPlayer(socket, { playerId: String(playerId), name: clean, ...hero })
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

room.loadQuestions().then(q => {
  console.log(`[questions] loaded ${describeQuestions(q)}`)
  server.listen(PORT, () => {
    console.log(`${TITLE} server on :${PORT} — room code ${ROOM_CODE}`)
  })
})

for (const sig of ['SIGTERM', 'SIGINT']) {
  process.on(sig, () => { flush(); process.exit(0) })
}
