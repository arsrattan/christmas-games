import express from 'express'
import http from 'http'
import { Server } from 'socket.io'
import path from 'path'
import fs from 'fs'
import { fileURLToPath } from 'url'
import { Room, TITLE, describeCards } from './room.js'
import { loadSnapshot, flush, snapshotFile } from './persist.js'
import { cleanHeroId } from '../../shared/heroes.js'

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
// Who can log in: tonight's roster (from Jeopardy, if ROSTER_URL is set) + players who joined here.
app.get('/api/roster', async (_req, res) => {
  await room.roster.refreshIfStale(1000, 2000)
  res.set('Cache-Control', 'no-store').set('Access-Control-Allow-Origin', '*').json(room.rosterView())
})
for (const route of ['/', '/host', '/gm']) {
  app.get(route, (_req, res) => {
    if (fs.existsSync(indexHtml)) res.sendFile(indexHtml)
    else res.status(503).type('text').send('Client not built yet: run `npm run faceoff:build`.')
  })
}

io.on('connection', socket => {
  socket.on('hello', async (msg, ack) => {
    try {
      const { role } = msg || {}
      if (role === 'host') room.addDisplay(socket)
      else if (role === 'gm') room.addGM(socket)
      else if (role === 'player') {
        const { code, playerId, name } = msg
        if (String(code || '').trim().toUpperCase() !== room.code) return ack?.({ error: 'Wrong room code: ask the host!' })
        if (!playerId || !String(name || '').trim()) return ack?.({ error: 'Name required' })
        const clean = String(name).trim().replace(/\s+/g, ' ').slice(0, 20)
        // heroId: optional; absent = keep this phone's card, null = no card
        const heroId = 'heroId' in msg ? cleanHeroId(msg.heroId) : undefined
        if ('heroId' in msg && heroId === undefined) return ack?.({ error: "That character isn't in tonight's deck" })
        // a phone new to this room: check tonight's roster is current, so nobody grabs a card
        // (or name) someone claimed in Jeopardy a moment ago
        if (!room.players.has(String(playerId))) await room.roster.refreshIfStale(0, 1500)
        const err = room.checkJoin(String(playerId), clean, heroId)
        if (err) return ack?.({ error: err })
        room.addPlayer(socket, { playerId: String(playerId), name: clean, heroId })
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

room.roster.start()
if (room.roster.enabled) console.log(`[roster] importing tonight's players from ${room.roster.url}/api/roster`)
room.loadCards().then(c => {
  console.log(`[cards] loaded ${describeCards(c)}`)
  server.listen(PORT, () => {
    console.log(`${TITLE} server on :${PORT}, room code ${ROOM_CODE}`)
  })
})

for (const sig of ['SIGTERM', 'SIGINT']) {
  process.on(sig, () => { flush(); process.exit(0) })
}
