// The whole night against one hub server: a custom party.config.yaml (room code, game names,
// team icons), guests registering once, the GM launching Jeopardy then Face-Off with every phone
// walking straight in, a late arrival, a kick, a restart, and a broken config.
// Usage: npm run party:smoke   (own server on a spare port, temp config + save folder)
import { spawn, spawnSync } from 'child_process'
import { io } from 'socket.io-client'
import os from 'os'
import path from 'path'
import fs from 'fs'
import { ENV } from '../server/config.js'

const PORT = 3997
const URL = `http://localhost:${PORT}`
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'party-smoke-'))
const DATA = path.join(TMP, 'data')
const CONFIG = path.join(TMP, 'party.config.yaml')
const wait = ms => new Promise(r => setTimeout(r, ms))
// the shell's own party settings (or a local .env) mustn't change what this checks
const BASE_ENV = Object.fromEntries(Object.entries(process.env).filter(([k]) => !(k in ENV) && !/^TEAM_\d+_/.test(k) && k !== 'PARTY_CONFIG'))
BASE_ENV.PARTY_DOTENV = '0'
BASE_ENV.INTRO_MS = '0'
// a music folder with one (fake) track, for the music settings and the /music route
BASE_ENV.MUSIC_DIR = path.join(TMP, 'music')
fs.mkdirSync(BASE_ENV.MUSIC_DIR, { recursive: true })
fs.writeFileSync(path.join(BASE_ENV.MUSIC_DIR, 'jingle.mp3'), 'ID3 not really an mp3')
let server = null
const clients = []
function cleanup(code) {
  for (const c of clients) c.s.disconnect()
  server?.kill()
  fs.rmSync(TMP, { recursive: true, force: true })
  process.exit(code)
}
const fail = msg => { console.error('FAIL:', msg); cleanup(1) }
const ok = msg => console.log(`ok   ${msg}`)

fs.writeFileSync(CONFIG, `
title: "Doom Before Christmas"
roomCode: xmas
games:
  jeopardy: { title: "Holiday Jeopardy" }
  faceoff: { title: "Gem Clash", wilds: 4 }
teams:
  - name: Avengers
    color: "#ff0000"
    icon: assets/icons/avengers.svg
  - name: X-Men
    icon: https://example.com/x.png
  - name: Fantastic Four
    color: "#00f"
    icon: assets/icons/nope.png
`)

async function start(extraEnv = {}) {
  server = spawn(process.execPath, ['party/server/index.js'], {
    env: { ...BASE_ENV, PORT: String(PORT), PARTY_CONFIG: CONFIG, PARTY_DATA_DIR: DATA, SEED: '3', ...extraEnv },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let log = ''
  server.stderr.on('data', d => { log += d })
  await new Promise((res, rej) => {
    server.stdout.on('data', d => { if (String(d).includes('room code')) res() })
    server.on('exit', c => rej(new Error(`server exited ${c}: ${log}`)))
    setTimeout(() => rej(new Error('server did not start')), 8000)
  }).catch(e => fail(e.message))
  return () => log
}
async function stop() {
  const s = server
  server = null
  await new Promise(r => { s.on('exit', r); s.kill('SIGTERM') })
}

function client(ns, hello) {
  const s = io(`${URL}${ns}`, { transports: ['websocket'], forceNew: true })
  const c = { s, state: null, kicked: false }
  clients.push(c)
  s.on('state', st => { c.state = st })
  s.on('kicked', () => { c.kicked = true })
  c.ready = new Promise((res, rej) => s.on('connect', () => s.emit('hello', hello, a => (a?.error ? rej(new Error(a.error)) : res(a)))))
  c.hello = msg => new Promise(res => s.emit('hello', msg, res))
  c.act = (type, payload) => new Promise(res => s.emit('action', { type, payload }, res))
  return c
}
const until = async (what, fn, ms = 3000) => {
  for (let t = 0; t < ms; t += 25) { if (fn()) return; await wait(25) }
  fail(`timed out waiting for ${what}`)
}

// ---- config ----
const check = env => spawnSync(process.execPath, ['party/server/config.js'], { env: { ...BASE_ENV, PARTY_CONFIG: CONFIG, ...env }, encoding: 'utf8' })
const cfg = check({})
if (cfg.status !== 0 || !cfg.stdout.includes('roomCode  XMAS') || !cfg.stdout.includes('icon file "assets/icons/nope.png" not found')) fail(`config:check output:\n${cfg.stdout}${cfg.stderr}`)
ok('config:check reads the file and flags the missing icon')

const envCfg = check({
  PARTY_TITLE: 'Env Party', ROOM_CODE: 'elf9', JEOPARDY_TITLE: 'Env Jeopardy', FACEOFF_ENABLED: 'no', FACEOFF_WILDS: '20',
  TEAM_2_COLOR: '#123456', TEAM_3_ICON: 'https://example.com/ff.png', TEAM_4_NAME: 'Guardians', TEAM_4_ICON: 'assets/icons/missing.svg',
  JEOPARDY_ENABLED: 'maybe',
})
const want = [
  'overridden by env:', 'title     Env Party', 'roomCode  ELF9', 'jeopardy: "Env Jeopardy"', 'faceoff: "Gem Clash" (disabled)',
  'team      X-Men #123456', 'Fantastic Four #00f  icon https://example.com/ff.png', 'team      Guardians',
  'FACEOFF_WILDS should be a whole number', 'Team "Guardians" (TEAM_4_ICON): icon file "assets/icons/missing.svg" not found',
  'JEOPARDY_ENABLED="maybe" should be true or false',
]
const miss = want.filter(w => !envCfg.stdout.includes(w))
if (envCfg.status !== 0 || miss.length) fail(`env overrides, missing ${JSON.stringify(miss)}:\n${envCfg.stdout}${envCfg.stderr}`)
const noFile = check({ PARTY_CONFIG: path.join(TMP, 'none.yaml'), TEAM_1_ICON: 'https://example.com/a.png', ROOM_CODE: 'ZZ' })
if (!noFile.stdout.includes('roomCode  ZZ') || !noFile.stdout.includes('Avengers #d0433b  icon https://example.com/a.png') || !noFile.stdout.includes('X-Men')) fail(`env without a file:\n${noFile.stdout}`)
ok('env vars override the file (title, code, game names, on/off, team color/icon, extra team) and warn by var name')

const dealAll = check({ FACEOFF_CARDS_PER_GAME: 'all' }), dealBad = check({ FACEOFF_CARDS_PER_GAME: '5' })
if (!dealAll.stdout.includes('4 wilds, all cards per game') || !dealBad.stdout.includes('100 cards per game') || !dealBad.stdout.includes('FACEOFF_CARDS_PER_GAME should be "all" or a whole number of 20 or more')) fail(`cards per game config:\n${dealAll.stdout}\n${dealBad.stdout}`)
ok('FACEOFF_CARDS_PER_GAME: "all" deals the whole pool; too few falls back to 100 with a warning')

const musicCfg = check({ MUSIC_VOLUME: '55', MUSIC_LOBBY: 'off', MUSIC_JEOPARDY: 'jingle.mp3, nope.mp3', MUSIC_FACEOFF: 'https://example.com/a.mp3,heroic' })
const musicWant = ['music     volume 55; lobby: off; jeopardy: jingle.mp3; faceoff: a.mp3, heroic', 'MUSIC_JEOPARDY: "nope.mp3" not found']
const musicMiss = musicWant.filter(w => !musicCfg.stdout.includes(w))
if (musicMiss.length) fail(`music settings, missing ${JSON.stringify(musicMiss)}:\n${musicCfg.stdout}`)
if (!check({}).stdout.includes('music     volume 30; lobby: carols; jeopardy: carols; faceoff: heroic')) fail('default music settings')
ok('music: built-in tracks by default; env picks files from the music folder or URLs, per screen, and flags missing files')

const serverLog = await start()
if (!serverLog().includes('nope.png')) fail('server did not warn about the missing icon')
const gm = client('/', { role: 'gm' })
const tv = client('/', { role: 'host' })
await Promise.all([gm.ready, tv.ready]).catch(e => fail(e.message))
await until('hub state', () => gm.state && tv.state)
{
  const s = gm.state
  if (s.code !== 'XMAS' || s.title !== 'Doom Before Christmas') fail(`code/title: ${s.code} ${s.title}`)
  if (s.games.map(g => g.title).join('|') !== 'Holiday Jeopardy|Gem Clash') fail(`games: ${s.games.map(g => g.title)}`)
  const [a, x, f] = s.teams
  if (a.color !== '#ff0000' || !a.icon?.startsWith('/team-icons/0-avengers.svg?v=')) fail(`Avengers: ${JSON.stringify(a)}`)
  if (x.icon !== 'https://example.com/x.png' || !x.color) fail(`X-Men: ${JSON.stringify(x)}`)
  if (f.icon !== null) fail('missing icon file should fall back to a dot')
  if (!s.warnings?.some(w => w.includes('nope.png'))) fail('GM does not see the config warning')
  if (tv.state.warnings) fail('the TV should not get config warnings')
  const icon = await fetch(`${URL}${a.icon}`)
  if (icon.status !== 200 || !icon.headers.get('content-type')?.includes('svg')) fail(`icon served as ${icon.status} ${icon.headers.get('content-type')}`)
  if ((await fetch(`${URL}/team-icons/../../package.json`)).status === 200) fail('icon route serves other files')
  ok('room code, title, game names, team colors and icons come from the config')

  // background music: the TV gets the playlists; the GM can switch it off and set the volume
  const m = tv.state.music
  if (!m?.on || m.volume !== 0.3 || m.scenes?.lobby?.[0]?.id !== 'carols' || m.scenes?.faceoff?.[0]?.id !== 'heroic') fail(`music state: ${JSON.stringify(m)}`)
  let r = await gm.act('music', { on: false, volume: 0.7 }); if (r?.error) fail(r.error)
  await until('music off', () => tv.state.music.on === false && tv.state.music.volume === 0.7)
  await gm.act('music', { on: true })
  await until('music back on', () => tv.state.music.on === true)
  if ((await fetch(`${URL}/music/jingle.mp3`)).status !== 200) fail('music file not served')
  if ((await fetch(`${URL}/music/..%2fpackage.json`)).status === 200) fail('music route serves other files')
  ok('music: the TV gets each screen\'s playlist, the GM turns it off/on and sets the volume, files are served from /music')
}

// ---- registration ----
const guests = [
  ['g1', 'Anmol', 'spider-man'], ['g2', 'Shanaya', 'wolverine'], ['g3', 'Arav', 'human-torch'],
  ['g4', 'Priya', null], ['g5', 'Dom', 'iron-man'], ['g6', 'Leena', 'phoenix'],
]
const phones = []
for (const [id, name, heroId] of guests) {
  const p = client('/', { role: 'player', register: true, code: 'xmas', playerId: id, name, heroId })
  await p.ready.catch(e => fail(`${name}: ${e.message}`))
  phones.push(p)
}
await until('6 guests', () => gm.state.players.length === 6)
{
  const lurker = client('/', { role: 'player' })
  await lurker.ready
  await until('lurker state', () => lurker.state)
  if (lurker.state.you !== null || lurker.state.players.length !== 6) fail('an unregistered phone should see the roster but not be in it')
  const errs = [
    [{ code: 'NOPE', playerId: 'x1', name: 'Zed', heroId: null }, 'Wrong room code'],
    [{ code: 'XMAS', playerId: 'x1', name: 'anmol', heroId: null }, 'already has that name'],
    [{ code: 'XMAS', playerId: 'x1', name: 'Zed', heroId: 'spider-man' }, 'Spider-Man is already taken by Anmol'],
    [{ code: 'XMAS', playerId: 'x1', name: 'Zed', heroId: 'batman' }, "isn't in tonight's deck"],
    [{ code: 'XMAS', playerId: 'x1', name: '  ', heroId: null }, 'Type your name'],
  ]
  for (const [msg, want] of errs) {
    const a = await lurker.hello({ role: 'player', register: true, ...msg })
    if (!a?.error?.includes(want)) fail(`register ${JSON.stringify(msg)}: got ${JSON.stringify(a)}`)
  }
  if (gm.state.players.length !== 6) fail('a refused registration was added')
  const me = phones[0].state.you
  if (me?.name !== 'Anmol' || me.heroId !== 'spider-man') fail(`you: ${JSON.stringify(me)}`)
  const anmol = gm.state.players.find(p => p.id === 'g1')
  if (anmol.team !== 'Avengers' || gm.state.players.find(p => p.id === 'g4').team !== null) fail('teams from cards wrong')
  // editing your card
  let a = await phones[3].hello({ role: 'player', register: true, code: 'XMAS', playerId: 'g4', name: 'Priya', heroId: 'the-thing' })
  if (a?.error) fail(`edit: ${a.error}`)
  await until('Priya on FF', () => gm.state.players.find(p => p.id === 'g4').team === 'Fantastic Four')
  a = await lurker.act('leave', {})
  if (!a?.error) fail('an unregistered phone could sign someone out')
  lurker.s.disconnect()
  ok('guests register once; wrong code, duplicate name, taken/unknown card refused; edits move teams')
}

// ---- Jeopardy ----
let a = await gm.act('launch', { game: 'jeopardy' })
if (a?.error) fail(`launch: ${a.error}`)
await until('everyone sees jeopardy', () => [tv, ...phones].every(c => c.state?.activeGame === 'jeopardy'))
const jgm = client('/jeopardy', { role: 'gm' })
await jgm.ready
await until('jeopardy state', () => jgm.state)
{
  const s = jgm.state
  if (s.title !== 'Holiday Jeopardy' || s.code !== 'XMAS') fail(`jeopardy title/code: ${s.title} ${s.code}`)
  if (s.players.length !== 6 || s.players.some(p => p.connected)) fail('guests should be seeded (offline) before their phones arrive')
  const av = s.teams.find(t => t.name === 'Avengers')
  if (av.color !== '#ff0000' || !av.icon?.startsWith('/team-icons/')) fail(`jeopardy team icon: ${JSON.stringify(av)}`)
  if (!av.members.some(m => m.id === 'g1') || !av.members.some(m => m.id === 'g5')) fail('Anmol and Dom should be on the Avengers already')
}
// phones walk in with the identity the hub hands them
const jPhones = guests.map(([id, name]) => client('/jeopardy', { role: 'player', code: 'XMAS', playerId: id, name, heroId: gm.state.players.find(p => p.id === id).heroId }))
await Promise.all(jPhones.map(p => p.ready)).catch(e => fail(`jeopardy hello: ${e.message}`))
await until('jeopardy phones online', () => jgm.state.players.filter(p => p.connected).length === 6)
if (jgm.state.players.length !== 6) fail('jeopardy duplicated a guest')
const gameList = () => gm.state.games
await jgm.act('start-game', {})
await until('jeopardy in progress', () => jgm.state.phase === 'game')
await gm.act('lobby', {})
await until('lobby shows jeopardy in progress', () => gm.state.activeGame === null && gameList()[0].status === 'in-progress')
await jgm.act('end-game', {})
await until('jeopardy finished', () => jgm.state.phase === 'end')
await gm.act('launch', { game: 'faceoff' })
await gm.act('lobby', {})
await until('jeopardy headline', () => gameList()[0].status === 'finished' && gameList()[0].headline)
for (const p of jPhones) p.s.disconnect()
ok(`Jeopardy: launched, 6 phones joined pre-seated on their teams, result in the lobby ("${gameList()[0].headline}")`)

// ---- Face-Off ----
await gm.act('launch', { game: 'faceoff' })
await until('everyone sees faceoff', () => [tv, ...phones].every(c => c.state?.activeGame === 'faceoff'))
const fgm = client('/faceoff', { role: 'gm' })
await fgm.ready
await until('faceoff state', () => fgm.state)
if (fgm.state.title !== 'Gem Clash' || fgm.state.code !== 'XMAS') fail(`faceoff title/code: ${fgm.state.title} ${fgm.state.code}`)
if (!fgm.state.teams?.some(t => t.name === 'Avengers' && t.icon?.startsWith('/team-icons/'))) fail('faceoff teams missing icons')
const fPhones = guests.map(([id, name]) => client('/faceoff', { role: 'player', code: 'XMAS', playerId: id, name, heroId: gm.state.players.find(p => p.id === id).heroId }))
await Promise.all(fPhones.map(p => p.ready)).catch(e => fail(`faceoff hello: ${e.message}`))
await until('faceoff phones online', () => fgm.state.players.filter(p => p.connected).length === 6)
a = await fgm.act('start-game', {})
if (a?.error) fail(`faceoff start: ${a.error}`)
await until('faceoff seats', () => fgm.state.game?.seats?.length === 6)
if (fgm.state.game.seats.map(s => s.id).join() !== guests.map(g => g[0]).join()) fail(`seat order is not registration order: ${fgm.state.game.seats.map(s => s.name)}`)
if (fgm.state.game.totalCards !== 100 + 4) fail(`wilds / cards per game from config not used: ${fgm.state.game.totalCards} cards`)
ok('Face-Off: launched, 6 phones joined, seats in registration order, 100 cards dealt + 4 wilds from the config')

// late arrival during the game gets a hub login AND a seat
const late = client('/', { role: 'player', register: true, code: 'XMAS', playerId: 'g7', name: 'Rhea', heroId: 'thor' })
await late.ready.catch(e => fail(`late: ${e.message}`))
await until('late seat', () => fgm.state.game.seats.length === 7)
if (late.state?.activeGame !== 'faceoff') fail('late phone did not land in the running game')
const lateF = client('/faceoff', { role: 'player', code: 'XMAS', playerId: 'g7', name: 'Rhea', heroId: 'thor' })
await lateF.ready.catch(e => fail(`late faceoff hello: ${e.message}`))
ok('a late arrival registers mid-game and gets a seat')

// kick from the hub removes them everywhere
a = await gm.act('kick', { playerId: 'g7' })
if (a?.error) fail(`kick: ${a.error}`)
await until('kicked', () => late.kicked && fgm.state.game.seats.length === 6 && !gm.state.players.some(p => p.id === 'g7'))
a = await phones[0].act('leave', {})
if (!a?.error) fail('signing out mid-game should be refused')
ok('kick removes a guest from the hub and the running game; no sign-out mid-game')

// ---- restart ----
const seatsBefore = fgm.state.game.seats.map(s => s.id).join()
for (const c of clients) c.s.disconnect()
clients.length = 0
await stop()
if (!fs.existsSync(path.join(DATA, 'hub.json'))) fail('hub.json not written')
const log2 = await start({ PARTY_TITLE: 'Env Party', JEOPARDY_TITLE: 'Env Jeopardy', TEAM_1_ICON: 'https://example.com/a.png' })
const gm2 = client('/', { role: 'gm' })
await gm2.ready
await until('restored hub', () => gm2.state)
const j2 = gm2.state.games.find(g => g.id === 'jeopardy')
if (gm2.state.title !== 'Env Party' || j2?.title !== 'Env Jeopardy' || gm2.state.teams[0]?.icon !== 'https://example.com/a.png') {
  fail(`env not applied to the live hub: ${JSON.stringify({ title: gm2.state.title, j: j2?.title, icon: gm2.state.teams[0]?.icon })} ${log2()}`)
}
ok('a server started with env vars shows them on every screen')
if (gm2.state.players.length !== 6 || gm2.state.activeGame !== 'faceoff') fail(`restore: ${gm2.state.players.length} guests, active ${gm2.state.activeGame}`)
const back = client('/', { role: 'player', playerId: 'g1', name: 'Anmol', heroId: 'spider-man' })
await back.ready
await until('Anmol back', () => back.state?.you?.name === 'Anmol')
const fgm2 = client('/faceoff', { role: 'gm' })
await fgm2.ready
await until('faceoff restored', () => fgm2.state?.game)
if (fgm2.state.game.seats.map(s => s.id).join() !== seatsBefore || !fgm2.state.game.paused) fail('faceoff not restored paused with the same seats')
ok('restart keeps the roster, the launched game and the game itself (paused)')

// a phone whose login the server lost signs back in by itself if its name and card are free
await gm2.act('reset-night', {})
await until('night reset', () => gm2.state.players.length === 0 && gm2.state.activeGame === null)
const ghost = client('/', { role: 'player', playerId: 'g2', name: 'Shanaya', heroId: 'wolverine' })
await ghost.ready
await until('auto re-register', () => gm2.state.players.some(p => p.id === 'g2' && p.heroId === 'wolverine'))
ok('reset night signs everyone out; a stored login is taken back if still free')

// ---- broken config ----
for (const c of clients) c.s.disconnect()
clients.length = 0
await stop()
fs.writeFileSync(CONFIG, 'title: "ok"\nteams:\n  - name: [unclosed\n')
const bad = spawnSync(process.execPath, ['party/server/index.js'], { env: { ...BASE_ENV, PORT: String(PORT), PARTY_CONFIG: CONFIG, PARTY_DATA_DIR: DATA }, encoding: 'utf8', timeout: 8000 })
if (bad.status === 0 || !/line \d+/.test(bad.stderr)) fail(`bad YAML should stop the server with a line number:\n${bad.stderr}`)
ok('invalid YAML stops the server with the line number')

console.log('PASS: party hub')
cleanup(0)
