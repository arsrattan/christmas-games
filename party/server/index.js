// One server for the whole night: the party hub on '/', MCU Jeopardy on '/jeopardy' and
// Multiverse Face-Off on '/faceoff', all behind one URL and one room code from party.config.yaml.
import express from 'express'
import http from 'http'
import { Server } from 'socket.io'
import path from 'path'
import fs from 'fs'
import { loadConfig, loadDotEnv, REPO_ROOT } from './config.js'
import { Hub } from './hub.js'
import { cleanHeroId } from '../../shared/heroes.js'
import { Room as JeopardyRoom } from '../../jeopardy/server/room.js'
import { wire as wireJeopardy } from '../../jeopardy/server/sockets.js'
import { flush as flushJeopardy } from '../../jeopardy/server/persist.js'
import { Room as FaceoffRoom } from '../../faceoff/server/room.js'
import { wire as wireFaceoff } from '../../faceoff/server/sockets.js'
import { loadSnapshot as loadFaceoff, flush as flushFaceoff } from '../../faceoff/server/persist.js'
import { musicDir } from '../../shared/media-files.js'

let config
try {
  if (loadDotEnv()) console.log('[config] read .env')
  config = loadConfig()
} catch (e) {
  console.error(`\n[config] ${e.message}\nFix party.config.yaml (npm run config:check) and start again.\n`)
  process.exit(1)
}
if (config.envUsed.length) console.log(`[config] from env: ${config.envUsed.join(', ')}`)
for (const w of config.warnings) console.warn(`[config] ${w}`)

const PORT = Number(process.env.PORT) || 3000
const DATA_DIR = path.resolve(REPO_ROOT, process.env.PARTY_DATA_DIR || 'party/.data')
const HUB_FILE = path.join(DATA_DIR, 'hub.json')
const gameCfg = id => config.games.find(g => g.id === id)

const app = express()
const server = http.createServer(app)
const io = new Server(server, { cors: { origin: true } })

// ---- the two games, each on its own namespace ----
const jeopardyNsp = io.of('/jeopardy')
const jeopardy = new JeopardyRoom(jeopardyNsp, config.roomCode, {
  title: gameCfg('jeopardy').title,
  teams: config.teams,
  sheetUrl: gameCfg('jeopardy').sheetCsvUrl,
  autoHost: gameCfg('jeopardy').autoHost,
  readAloud: gameCfg('jeopardy').readAloud,
  stateFile: path.join(DATA_DIR, 'jeopardy.json'),
})
if (jeopardy.restored) console.log(`[jeopardy] restored ${jeopardy.restored.players} player(s) (saved ${jeopardy.restored.savedAt})`)
wireJeopardy(jeopardyNsp, jeopardy)

const faceoffNsp = io.of('/faceoff')
const faceoff = new FaceoffRoom(faceoffNsp, config.roomCode, {
  title: gameCfg('faceoff').title,
  teams: config.teams,
  sheetUrl: gameCfg('faceoff').sheetCsvUrl,
  wilds: gameCfg('faceoff').wilds,
  cardsPerGame: gameCfg('faceoff').cardsPerGame,
  matching: gameCfg('faceoff').matching,
  seed: process.env.SEED,
  stateFile: path.join(DATA_DIR, 'faceoff.json'),
})
{
  const r = loadFaceoff(faceoff)
  if (r) console.log(`[faceoff] restored ${r.players} player(s) (saved ${r.savedAt})`)
}
wireFaceoff(faceoffNsp, faceoff)

await Promise.all([jeopardy.loadQuestions?.(), faceoff.loadCards?.()].map(p => Promise.resolve(p).catch(e => console.error(e))))

// ---- the hub ----
const hub = new Hub(io.of('/'), config, { jeopardy: { id: 'jeopardy', room: jeopardy }, faceoff: { id: 'faceoff', room: faceoff } })
{
  let snap = null
  try { if (fs.existsSync(HUB_FILE)) snap = JSON.parse(fs.readFileSync(HUB_FILE, 'utf8')) } catch (e) { console.error(`[hub] couldn't read ${HUB_FILE}:`, e.message) }
  const n = hub.restore(snap)
  if (n) {
    // make sure every guest is in every game (a game snapshot could be older than the roster)
    for (const p of hub.players.values()) hub.seedGames(p)
    console.log(`[hub] restored ${n} guest(s)${hub.activeGame ? `, ${hub.activeGame} on` : ''}`)
  }
}
let saveTimer = null
hub.onChange = () => {
  clearTimeout(saveTimer)
  saveTimer = setTimeout(saveHub, 400)
}
function saveHub() {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true })
    const tmp = `${HUB_FILE}.tmp`
    fs.writeFileSync(tmp, JSON.stringify({ savedAt: new Date().toISOString(), ...hub.toJSON() }))
    fs.renameSync(tmp, HUB_FILE)
  } catch (e) { console.error('[hub] save failed:', e.message) }
}

io.of('/').on('connection', socket => {
  socket.on('hello', (msg, ack) => {
    try {
      const role = msg?.role
      if (role === 'host' || role === 'gm') {
        socket.data.role = role
      } else if (role === 'player') {
        socket.data.role = 'player'
        // a phone that hasn't registered yet just watches (it needs the taken-card list)
        const playerId = String(msg.playerId || '')
        const known = hub.players.get(playerId)
        if (msg.register) {
          // new guest, or a guest editing their name / card
          const reg = { code: msg.code, playerId, name: msg.name, heroId: msg.heroId ?? null }
          const err = hub.checkRegister(reg)
          if (err) { hub.sync(); return ack?.({ error: err }) }
          hub.register(socket, reg)
        } else if (known) {
          // reconnect: the server's copy wins (the GM may have renamed them)
          known.sockets.add(socket.id)
          socket.data.playerId = playerId
        } else if (playerId && msg.name) {
          // a phone that remembers a login the server lost (e.g. a redeploy wiped the save file):
          // take it back if the name and card are still free, else send them to the form
          const reg = { code: hub.code, playerId, name: msg.name, heroId: msg.heroId ?? null }
          if (hub.checkRegister(reg)) { hub.sync(); return ack?.({ error: 'gone' }) }
          hub.register(socket, reg)
        }
      } else return ack?.({ error: 'Unknown role' })
      hub.sync()
      ack?.({ ok: true, rev: hub.rev })
    } catch (e) {
      console.error('[hub] hello', e)
      ack?.({ error: 'Server error' })
    }
  })

  socket.on('action', (msg, ack) => {
    try {
      const { type, payload } = msg || {}
      let err
      if (socket.data.role === 'gm') err = hub.gmAction(type, payload)
      else if (socket.data.role === 'player' && type === 'leave' && socket.data.playerId) {
        // "That's not me": forget this phone's registration so it can start over
        err = hub.activeGame ? 'Wait until the game ends to change your login' : hub.kick(socket.data.playerId)
      } else err = 'Not allowed'
      if (err) return ack?.({ error: err })
      hub.sync()
      ack?.({ ok: true, rev: hub.rev })
    } catch (e) {
      console.error('[hub] action', e)
      ack?.({ error: 'Server error' })
    }
  })

  socket.on('disconnect', () => hub.dropSocket(socket))
})

// ---- HTTP ----
const dist = path.join(REPO_ROOT, 'party', 'client', 'dist')
const indexHtml = path.join(dist, 'index.html')
app.get('/healthz', (_req, res) => res.json({ ok: true, code: hub.code, activeGame: hub.activeGame }))

// Team icons from party.config.yaml (local files; URLs go straight to the browser).
app.get('/team-icons/:file', (req, res) => {
  const abs = config.iconFiles.get(`/team-icons/${req.params.file}`)
  if (!abs) return res.status(404).end()
  res.set('Cache-Control', 'public, max-age=31536000, immutable')
  res.sendFile(abs)
})

// Who's here tonight, for the phone card pickers inside the games.
app.get('/api/roster', (_req, res) => {
  res.set('Cache-Control', 'no-store')
  res.json({ code: hub.code, players: hub.publicState().players.map(p => ({ id: p.id, name: p.name, heroId: cleanHeroId(p.heroId) || null })) })
})

// Jeopardy's festive photos (jeopardy/client/public/photos).
const photoDir = path.join(REPO_ROOT, 'jeopardy', 'client', 'public', 'photos')
const PHOTO_RE = /\.(svg|jpe?g|png|gif|webp|avif)$/i
app.use('/photos', express.static(photoDir))
// Background music files and Name That Tune clips (see music/README.md).
app.use('/music', express.static(musicDir(), { fallthrough: false }))
app.get('/api/photos', (_req, res) => {
  const names = fs.existsSync(photoDir) ? fs.readdirSync(photoDir).filter(f => PHOTO_RE.test(f)).sort() : []
  res.json(names.map(f => `/photos/${encodeURIComponent(f)}`))
})

app.use(express.static(dist, { index: false }))
app.get(['/', '/host', '/gm'], (_req, res) => {
  if (fs.existsSync(indexHtml)) res.sendFile(indexHtml)
  else res.status(503).type('text').send('Client not built yet: run `npm run build`.')
})

server.listen(PORT, () => {
  console.log(`\n${config.title}: http://localhost:${PORT}  (TV /host, GM /gm, phones /), room code ${hub.code}`)
  console.log(`Games: ${config.games.filter(g => g.enabled).map(g => g.title).join(', ')}`)
  console.log(`Saving to ${path.relative(REPO_ROOT, DATA_DIR)}/\n`)
})

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    clearTimeout(saveTimer)
    saveHub()
    try { flushJeopardy?.(jeopardy) } catch {}
    try { flushFaceoff?.(faceoff) } catch {}
    process.exit(0)
  })
}
