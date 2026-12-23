// Plays a full Multiverse Face-Off game against a live server: GM + TV + 6 phones, the whole deck
// to the end, resolving every face-off (alternating GM taps and "They got me" concessions).
// Also: one stale tap, one undo, one skip, out-of-turn flips, and a server restart mid-game
// (the game must come back paused with nothing lost).
// Asserts: cascades and wilds happened, card totals are conserved after every step, and the
// draw pile never shows up in any payload any client received.
// Logins: a character card picked at join is kept; someone else's card, a card that was never
// printed, a duplicate name and a wrong room code are refused. All sockets use the /faceoff namespace.
// Usage: npm run faceoff:smoke          (SEED=… to try another shuffle)
import { spawn } from 'child_process'
import { io } from 'socket.io-client'
import os from 'os'
import path from 'path'
import fs from 'fs'
import { loadCards } from '../server/cards.js'

const PORT = 3998
const SEED = process.env.SEED || '7'
const STATE = path.join(os.tmpdir(), `faceoff-smoke-${Date.now()}.json`)
const URL = `http://localhost:${PORT}`
const NS = `${URL}/faceoff`
const wait = ms => new Promise(r => setTimeout(r, ms))
let server = null
const fail = msg => { console.error('FAIL:', msg); cleanup(1) }
function cleanup(code) { server?.kill(); try { fs.unlinkSync(STATE) } catch {} ; process.exit(code) }
process.on('unhandledRejection', e => fail(e?.message || String(e)))

async function startServer() {
  server = spawn(process.execPath, ['faceoff/server/index.js'], {
    env: { ...process.env, PORT: String(PORT), ROOM_CODE: 'FACE', STATE_FILE: STATE, SHEET_CSV_URL: '', SEED, CARDS_CSV: '', INTRO_MS: '300', MATCHING: 'forced' },
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  await new Promise((res, rej) => {
    server.stdout.on('data', d => { process.stdout.write(`[server] ${d}`); if (String(d).includes('server on')) res() })
    setTimeout(() => rej(new Error('server did not start')), 8000)
  }).catch(e => fail(e.message))
}

async function stopServer() {
  const s = server
  await new Promise(res => { s.on('exit', res); s.kill('SIGTERM') })
}

process.env.SHEET_CSV_URL = ''
process.env.CARDS_CSV = ''
const { cards } = await loadCards()
const CATEGORY_JSON = cards.map(c => JSON.stringify(c.category)) // exact JSON string literals
if (cards.length < 300) fail(`expected 300+ cards in content/cards.csv, got ${cards.length}`)
if (new Set(cards.map(c => c.category.toLowerCase())).size !== cards.length) fail('content/cards.csv has duplicate categories')
const DEAL = 100 // the default cards per game

await startServer()

// ---- clients: every state payload is recorded for the leak check ----
const payloads = [] // JSON strings, in arrival order
const clients = []
const held = {} // actions refused while a pop-up card was up, by type
function client(hello) {
  const s = io(NS, { transports: ['websocket'], reconnectionDelay: 100, reconnectionDelayMax: 300 })
  const c = { s, state: null, hello }
  s.on('state', st => { c.state = st; payloads.push(JSON.stringify(st)) })
  c.ready = new Promise((res, rej) => s.on('connect', () => s.emit('hello', hello, a => (a?.error ? rej(new Error(a.error)) : res()))))
  c.act = async (type, payload) => {
    let r
    // flips and concessions wait while a pop-up card is up ("Read the card first"): wait, retry
    for (let i = 0; ; i++) {
      r = await new Promise(res => s.emit('action', { type, payload }, res))
      if (!/^Read the card/.test(r?.error || '') || i > 20) break
      held[type] = (held[type] || 0) + 1
      await new Promise(res => setTimeout(res, 80))
    }
    if (r?.rev) await until(() => clients.every(x => (x.state?.rev || 0) >= r.rev), `state rev ${r.rev} after ${type}`)
    return r
  }
  clients.push(c)
  return c
}
async function until(cond, what, ms = 4000) {
  const t0 = Date.now()
  while (!cond()) {
    if (Date.now() - t0 > ms) fail(`timed out waiting for ${what}`)
    await wait(5)
  }
}

const gm = client({ role: 'gm' })
const tv = client({ role: 'host' })
const names = ['Anmol', 'Shanaya', 'Arav', 'Jess P.', 'Dom', 'Priya']
await Promise.all([gm.ready, tv.ready]).catch(e => fail(e.message))
const phones = []
// Anmol picks spider-man, Shanaya phoenix, Arav "no card"; the rest send no hero at all.
const HERO = { 0: 'spider-man', 1: 'phoenix', 2: null }
for (const [i, name] of names.entries()) { // one at a time: seats follow join order
  const hello = { role: 'player', code: 'FACE', playerId: `p${i}`, name }
  if (i in HERO) hello.heroId = HERO[i]
  const p = client(hello)
  await p.ready.catch(e => fail(e.message))
  phones.push(p)
}
const phoneOf = id => phones.find(p => p.hello.playerId === id)
await until(() => clients.every(c => c.state?.players?.length === 6), 'everyone in the lobby')

// ---- leak check helpers ----
const revealed = new Set()
let scanned = 0
function scan() {
  for (; scanned < payloads.length; scanned++) {
    const p = payloads[scanned]
    if (p.includes('"deck":')) fail('a payload contains a "deck" field')
    CATEGORY_JSON.forEach((c, i) => { if (p.includes(c)) revealed.add(i) })
  }
}
scan()
if (revealed.size) fail(`lobby payloads already contain ${revealed.size} categories`)

// ---- logins: picked heroes kept, bad joins refused ----
{
  const heroOf = id => gm.state.players.find(p => p.id === id)?.heroId
  if (heroOf('p0') !== 'spider-man') fail(`Anmol did not keep the hero he picked, has ${heroOf('p0')}`)
  if (heroOf('p1') !== 'phoenix') fail('Shanaya did not keep the hero she picked')
  if (heroOf('p2') !== null) fail('a no-card player got a hero')
  const bad = io(NS, { transports: ['websocket'] })
  await new Promise(res => bad.on('connect', res))
  const try_ = msg => new Promise(res => bad.emit('hello', { role: 'player', code: 'FACE', playerId: 'x', name: 'X', ...msg }, res))
  if (!(await try_({ code: 'NOPE' }))?.error) fail('wrong room code accepted')
  if (!(await try_({ name: 'dom' }))?.error) fail('duplicate name accepted')
  if (!(await try_({ heroId: 'phoenix' }))?.error) fail("someone else's hero (from this room) was accepted")
  if (!(await try_({ heroId: 'hulk' }))?.error) fail('a character that was never printed was accepted')
  bad.close()
  const roster = await (await fetch(`${URL}/api/roster`)).json()
  if (roster.code !== 'FACE' || roster.players.length !== 6) fail('/api/roster should list the 6 players in this room (and no refused joins)')
  if (roster.players.find(p => p.id === 'p1')?.heroId !== 'phoenix') fail('/api/roster lost a taken hero')
}

if (!(await phones[0].act('flip'))?.error) fail('flip allowed in the lobby')
let r = await gm.act('start-game')
if (r?.error) fail(`start: ${r.error}`)
const g0 = gm.state.game
if (g0.totalCards !== DEAL + 6) fail(`expected ${DEAL} dealt + 6 wilds = ${DEAL + 6} cards, got ${g0.totalCards}`)
if (gm.state.cards.count !== cards.length || gm.state.cards.perGame !== DEAL) fail(`GM card counts: ${JSON.stringify(gm.state.cards)}`)
if (g0.seats.map(s => s.name).join('|') !== names.join('|')) fail(`seats not in join order: ${g0.seats.map(s => s.name)}`)

function conservation(where) {
  for (const c of [gm, tv, ...phones]) {
    const g = c.state.game
    const sum = g.deckCount + g.seats.reduce((n, s) => n + s.pileCount + s.wonCount, 0) + (g.wild ? 1 : 0) + g.wildsSpent + g.discardCount
    if (sum !== g.totalCards) fail(`${where}: card totals ${sum} != ${g.totalCards}`)
  }
}

let flips = 0, gmWins = 0, concessions = 0, faceoffs = 0, maxChainSeen = 0, wildsSeen = 0
let didStale = false, didUndo = false, didSkip = false, didOutOfTurn = false, didRestart = false
for (let step = 0; gm.state.phase !== 'end'; step++) {
  if (step > 3000) fail('game did not finish')
  const g = gm.state.game
  if (g.paused) fail('unexpectedly paused')

  if (g.faceoff) {
    const f = g.faceoff
    faceoffs++
    maxChainSeen = Math.max(maxChainSeen, f.chain)
    if (f.a.mustName !== f.b.category || f.b.mustName !== f.a.category) fail('mustName is not the opponent\'s category')
    if (tv.state.game.faceoff?.id !== f.id) fail('TV is not showing the face-off')

    if (!didStale) {
      didStale = true
      if (!(await gm.act('resolve', { winnerId: f.a.id, faceoffId: f.id + 999 }))?.error) fail('stale GM tap was accepted')
      if (!(await phoneOf(f.b.id).act('concede', { faceoffId: f.id - 1 }))?.error) fail('stale concede was accepted')
      if (!(await phoneOf(g.turnPlayerId).act('flip'))?.error) fail('flip allowed during a face-off')
      const outsider = phones.find(p => p.hello.playerId !== f.a.id && p.hello.playerId !== f.b.id)
      if (!(await outsider.act('concede', { faceoffId: f.id }))?.error) fail('a bystander conceded someone else\'s face-off')
    }

    if (!didUndo && faceoffs >= 3) {
      didUndo = true
      const before = JSON.stringify(g.seats.map(s => [s.pileCount, s.wonCount])) + g.deckCount
      r = await gm.act('resolve', { winnerId: f.a.id, faceoffId: f.id }); if (r?.error) fail(`resolve before undo: ${r.error}`)
      if (!gm.state.game.canUndo) fail('canUndo false right after a result')
      r = await gm.act('undo'); if (r?.error) fail(`undo: ${r.error}`)
      const after = JSON.stringify(gm.state.game.seats.map(s => [s.pileCount, s.wonCount])) + gm.state.game.deckCount
      if (before !== after) fail('undo did not restore the piles')
      const nf = gm.state.game.faceoff
      if (!nf || nf.a.id !== f.a.id || nf.b.id !== f.b.id) fail('undo did not restore the face-off')
      if (nf.id === f.id) fail('restored face-off kept its old id')
      if (!(await gm.act('resolve', { winnerId: f.a.id, faceoffId: f.id }))?.error) fail('old face-off id accepted after undo')
      conservation('after undo')
      continue
    }

    if (!didSkip && faceoffs >= 6) {
      didSkip = true
      const before = JSON.stringify(g.seats.map(s => [s.pileCount, s.wonCount]))
      r = await gm.act('skip', { faceoffId: f.id }); if (r?.error) fail(`skip: ${r.error}`)
      if (JSON.stringify(gm.state.game.seats.map(s => [s.pileCount, s.wonCount])) !== before) fail('skip moved a card')
      const nf = gm.state.game.faceoff
      if (nf && nf.a.id === f.a.id && nf.b.id === f.b.id && nf.a.category === f.a.category && nf.b.category === f.b.category) fail('skipped face-off came straight back')
      conservation('after skip')
      continue
    }

    const winner = faceoffs % 2 === 0 ? f.a : f.b
    const loser = winner === f.a ? f.b : f.a
    const wonBefore = g.seats.find(s => s.id === winner.id).wonCount
    if (faceoffs % 4 < 2) {
      r = await gm.act('resolve', { winnerId: winner.id, faceoffId: f.id }); gmWins++
    } else {
      r = await phoneOf(loser.id).act('concede', { faceoffId: f.id }); concessions++
    }
    if (r?.error) fail(`resolve: ${r.error}`)
    const st = gm.state
    if (st.game.seats.find(s => s.id === winner.id).wonCount !== wonBefore + 1) fail('winner did not get the card')
    if (st.game.lastResult?.winnerId !== winner.id) fail('lastResult wrong')
  } else {
    const turnId = g.turnPlayerId
    if (!didOutOfTurn) {
      didOutOfTurn = true
      const other = phones.find(p => p.hello.playerId !== turnId)
      if (!(await other.act('flip'))?.error) fail('out-of-turn flip accepted')
    }
    // Mid-game restart: the game must survive, paused, with every card where it was.
    if (!didRestart && g.deckCount <= g.totalCards / 2) {
      didRestart = true
      const before = JSON.stringify(g.seats.map(s => [s.id, s.showing?.category, s.pileCount, s.wonCount])) + g.deckCount + g.turnPlayerId
      await wait(300) // let the debounced snapshot land too (SIGTERM flushes anyway)
      await stopServer()
      await startServer()
      await until(() => clients.every(c => c.s.connected), 'clients to reconnect')
      await until(() => gm.state.game?.paused === true && phones.every(p => p.state?.game?.seats.find(s => s.id === p.hello.playerId)?.connected), 'restored paused game with phones back')
      const after = JSON.stringify(gm.state.game.seats.map(s => [s.id, s.showing?.category, s.pileCount, s.wonCount])) + gm.state.game.deckCount + gm.state.game.turnPlayerId
      if (before !== after) fail('restored game differs from before the restart')
      if (!(await phoneOf(turnId).act('flip'))?.error) fail('flip allowed while paused')
      r = await gm.act('resume'); if (r?.error) fail(`resume: ${r.error}`)
      conservation('after restart')
      continue
    }
    const before = revealed.size
    const wildBefore = g.stats.wildsFlipped
    // Mostly phones flip; every 10th flip the GM flips for the player (dead-phone fallback).
    r = flips % 10 === 9 ? await gm.act('flip-for') : await phoneOf(turnId).act('flip')
    if (r?.error) fail(`flip by ${turnId}: ${r.error}`)
    flips++
    scan()
    if (revealed.size - before > 1) fail(`one flip revealed ${revealed.size - before} new categories: draw pile leaked`)
    const ng = gm.state.game
    if (ng.stats.wildsFlipped > wildBefore) {
      wildsSeen++
      if (ng.turnPlayerId !== turnId) fail('turn moved after a wild; the flipper should go again')
      if (!ng.wild) fail('wild not in the center')
    }
  }
  scan()
  conservation(`step ${step}`)
}

scan()
const end = gm.state
const fg = end.game
if (fg.deckCount !== 0) fail(`game ended with ${fg.deckCount} cards in the deck`)
if (fg.faceoff) fail('game ended with a face-off pending')
if (!end.standings?.length) fail('no standings')
if (maxChainSeen < 2) fail(`no cascade happened (max chain ${maxChainSeen}); try another SEED`)
if (wildsSeen < 1) fail('no wild was flipped')
if (fg.wildsSpent + (fg.wild ? 1 : 0) !== 6) fail('not all 6 wilds were played')
if (!didUndo || !didSkip || !didRestart) fail(`coverage: undo ${didUndo} skip ${didSkip} restart ${didRestart}`)
// any category never flipped must never have been sent: every dealt card is flipped by the end, so
// exactly the dealt categories appear, and the rest of the pool never leaves the server
if (revealed.size !== DEAL) fail(`expected the ${DEAL} dealt categories to have been revealed by the end, saw ${revealed.size}`)
conservation('end')

// Undo the very last result from the end screen, then redo it.
if (fg.canUndo) {
  r = await gm.act('undo'); if (r?.error) fail(`undo from end: ${r.error}`)
  if (gm.state.phase !== 'game' || !gm.state.game.faceoff) fail('undo from the end screen did not reopen the face-off')
  for (let i = 0; gm.state.phase !== 'end'; i++) {
    if (i > 50) fail('game did not end again after undo')
    const f = gm.state.game.faceoff
    r = await gm.act('resolve', { winnerId: f.a.id, faceoffId: f.id }); if (r?.error) fail(`re-resolve: ${r.error}`)
  }
}

// Someone shows up after the game: they're in the room with their card, and the end screen stays.
{
  const rhea = client({ role: 'player', code: 'FACE', playerId: 'jx-9', name: 'Rhea', heroId: 'thor' })
  await rhea.ready.catch(e => fail(`late login: ${e.message}`))
  await until(() => gm.state.players.some(p => p.id === 'jx-9'), 'Rhea in the room')
  if (gm.state.players.find(p => p.id === 'jx-9').heroId !== 'thor') fail('late login lost the hero')
  if (gm.state.phase !== 'end') fail('a late login changed the phase')
}

// pop-up cards: each mechanic introduced exactly once, the first time it happens
const introKeys = new Map()
for (const p of payloads) { const i = JSON.parse(p).game?.intro; if (i) introKeys.set(i.id, (introKeys.get(i.id) || new Set()).add(i.key)) }
for (const id of ['faceoff', 'cascade', 'wild']) if (introKeys.get(id)?.size !== 1) fail(`pop-up card for ${id}: ${introKeys.get(id)?.size || 0} intros`)
if (!held.flip) fail(`no flip was held back by a pop-up card (${JSON.stringify(held)})`)
console.log(`PASS: ${flips} flips (${wildsSeen} wilds), ${faceoffs} face-offs, longest cascade ${maxChainSeen}, ${gmWins} GM taps, ${concessions} concessions, held for a card: ${JSON.stringify(held)}`)
console.log('  standings:', gm.state.standings.map(s => `${s.name} ${s.score}`).join(', '))
for (const c of clients) c.s.close()
cleanup(0)
