// Stage a live table against a running Face-Off server: bot phones join, the game starts, and
// bots flip (resolving other face-offs) until a face-off is on screen. Then it holds the table
// so you can look at /host, /gm and a phone. Ctrl-C to quit.
//
//   node faceoff/test/stage.js --players 12                 bots fill 12 seats
//   node faceoff/test/stage.js --players 12 --humans 1      wait for 1 real phone, then play until it's in a face-off
//   options: --url http://localhost:3003  --ns /faceoff  --code FACE  --cascade (hold a cascade, not a first face-off)
//            --hold table (stop with no face-off showing)  --exit (quit once staged; bots stay seated, offline)
//   against the party hub: --url <hub URL> --code <its room code> (the namespace is the same, /faceoff)
//
// Good for rehearsing as GM: run the server with SEED=1, stage 10 bots, join from your phone.
// Only earlier bots (bot-*) are kicked at the start; real players stay seated.
import { io } from 'socket.io-client'
import { HEROES } from '../../shared/heroes.js'

const args = process.argv.slice(2)
const opt = (name, dflt) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : dflt }
const flag = name => args.includes(`--${name}`)
const URL = opt('url', 'http://localhost:3003')
const NS = opt('ns', '/faceoff')
const CODE = opt('code', 'FACE')
const HUMANS = Number(opt('humans', 0))
const TOTAL = Number(opt('players', 12))
const WANT_CASCADE = flag('cascade')
const HOLD = opt('hold', 'faceoff') // 'faceoff' or 'table' (stop between face-offs, the grid in view)
const NAMES = ['Anmol', 'Shanaya', 'Arav', 'Jess P.', 'Dom', 'Priya', 'Marcus', 'Leena', 'Tobias', 'Kat', 'Rohan', 'Maya', 'Big Mike', 'Sasha', 'Vik', 'Noor', 'Ellie', 'Sam']
const wait = ms => new Promise(r => setTimeout(r, ms))

function client(hello) {
  const s = io(URL.replace(/\/+$/, '') + NS, { transports: ['websocket'] })
  const c = { s, state: null, hello }
  s.on('state', st => { c.state = st })
  c.ready = new Promise((res, rej) => s.on('connect', () => s.emit('hello', hello, a => (a?.error ? rej(new Error(a.error)) : res()))))
  c.act = (type, payload) => new Promise(res => s.emit('action', { type, payload }, res))
  return c
}

const gm = client({ role: 'gm' })
await gm.ready
await wait(150)
if (gm.state.phase !== 'lobby') { await gm.act('reset'); await wait(100) }
// clear leftover bots from an earlier staging run
for (const p of gm.state.players) if (p.id.startsWith('bot-')) await gm.act('kick', { playerId: p.id })
await wait(100)

// bots take character cards nobody in this room holds (from its GET /api/roster); without one, no cards
const roster = await fetch(`${URL.replace(/\/+$/, '')}/api/roster`).then(r => (r.ok ? r.json() : null)).catch(() => null)
const freeHeroes = Array.isArray(roster?.players) ? HEROES.map(h => h.id).filter(id => !roster.players.some(p => p.heroId === id)) : []
const here = new Set(gm.state.players.map(p => p.name.toLowerCase()))
const botNames = NAMES.filter(n => !here.has(n.toLowerCase()))
const bots = []
for (let i = 0; i < TOTAL - HUMANS; i++) {
  const b = client({ role: 'player', code: CODE, playerId: `bot-${i}`, name: botNames[i % botNames.length], heroId: freeHeroes[i] || null })
  await b.ready
  bots.push(b)
}
const botIds = new Set(bots.map(b => b.hello.playerId))
if (HUMANS) {
  console.log(`Waiting for ${HUMANS} real phone(s) to join ${URL} with code ${CODE}…`)
  while (gm.state.players.length < TOTAL) await wait(200)
}
await gm.act('start-game')
await wait(150)
const humans = new Set(gm.state.players.map(p => p.id).filter(id => !botIds.has(id)))
const botOf = id => bots.find(b => b.hello.playerId === id)

for (let step = 0; step < 2000; step++) {
  await wait(25)
  const g = gm.state.game
  if (!g || gm.state.phase !== 'game') break
  const f = g.faceoff
  if (f) {
    const involvesHuman = humans.has(f.a.id) || humans.has(f.b.id)
    const goodEnough = (!humans.size || involvesHuman) && (!WANT_CASCADE || f.chain > 1)
    // hold once ~a third of the deck is out, so the table looks lived-in
    if (HOLD === 'faceoff' && goodEnough && g.deckCount < g.totalCards * 0.7) {
      console.log(`Holding: ${f.a.name} vs ${f.b.name}${f.chain > 1 ? ` (cascade ×${f.chain})` : ''}. ${f.a.name} must name "${f.a.mustName}", ${f.b.name} must name "${f.b.mustName}".`)
      break
    }
    await gm.act('resolve', { winnerId: step % 2 ? f.a.id : f.b.id, faceoffId: f.id })
  } else {
    if (HOLD === 'table' && g.deckCount < g.totalCards * 0.6) { console.log('Holding the table between face-offs.'); break }
    const who = g.turnPlayerId
    if (humans.has(who)) await gm.act('flip-for')
    else await botOf(who)?.act('flip')
  }
}
console.log('Table is live. Ctrl-C to quit (bots disconnect).')
if (args.includes('--exit')) process.exit(0)
