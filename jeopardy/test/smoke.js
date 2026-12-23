// Plays a full Merry Doomsday Jeopardy game against a live server: GM + 5 phones on the
// default faction teams, every clue (normal + all six Infinity Stone votes) to the end.
// Also checks the hero login: a character card auto-joins its faction team, heroes are unique,
// and GET /api/roster. Clients connect to the /jeopardy namespace, as in the party hub.
// Room options / seedPlayer / summary(): test/hub-api.js.
// Usage: npm run jeopardy:smoke   (starts its own server on a spare port with a temp state file)
import { spawn } from 'child_process'
import { io } from 'socket.io-client'
import os from 'os'
import path from 'path'
import fs from 'fs'

const PORT = 3999
const STATE = path.join(os.tmpdir(), `doomsday-smoke-${Date.now()}.json`)
const URL = `http://localhost:${PORT}`
const wait = ms => new Promise(r => setTimeout(r, ms))
const fail = msg => { console.error('FAIL:', msg); cleanup(1) }

const server = spawn(process.execPath, ['jeopardy/server/index.js'], {
  env: { ...process.env, PORT: String(PORT), ROOM_CODE: 'DOOM', STATE_FILE: STATE, SHEET_CSV_URL: '', INTRO_MS: '400' },
  stdio: ['ignore', 'pipe', 'inherit'],
})
function cleanup(code) { server.kill(); try { fs.unlinkSync(STATE) } catch {} ; process.exit(code) }
await new Promise((res, rej) => {
  server.stdout.on('data', d => { process.stdout.write(`[server] ${d}`); if (String(d).includes('server on')) res() })
  setTimeout(() => rej(new Error('server did not start')), 8000)
}).catch(e => fail(e.message))

const intros = new Set() // pop-up cards seen by any client
let heldBuzzes = 0 // buzzes refused because a card was up
function client(hello) {
  const s = io(`${URL}/jeopardy`, { transports: ['websocket'] })
  const c = { s, state: null }
  s.on('state', st => { c.state = st; if (st.game?.intro) intros.add(st.game.intro.id) })
  c.ready = new Promise((res, rej) => s.on('connect', () => s.emit('hello', hello, a => (a?.error ? rej(new Error(a.error)) : res()))))
  c.send = (type, payload) => new Promise(res => s.emit('action', { type, payload }, res))
  // a buzz while a pop-up card is up is refused ("Read the card first"); wait it out and retry
  c.act = async (type, payload) => {
    for (let i = 0; ; i++) {
      const r = await c.send(type, payload)
      if (!/^Read the card/.test(r?.error || '') || i > 20) return r
      heldBuzzes++
      await wait(100)
    }
  }
  return c
}

const gm = client({ role: 'gm' })
const tv = client({ role: 'host' })
const names = ['Anmol', 'Shanaya', 'Arav', 'Jess P.', 'Dom']
// Phone 0 logs in with a character card; the rest are "no card" phones from before the hero picker.
const phones = names.map((name, i) => client({ role: 'player', code: 'DOOM', playerId: `p${i}`, name, ...(i === 0 ? { heroId: 'spider-man' } : {}) }))
await Promise.all([gm.ready, tv.ready, ...phones.map(p => p.ready)]).catch(e => fail(e.message))
await wait(200)

const teams = gm.state.teams
if (teams.map(t => t.name).join('|') !== 'Avengers|X-Men|Fantastic Four') fail(`default teams wrong: ${teams.map(t => t.name)}`)
if (teams.some(t => t.icon !== null)) fail('standalone teams should have icon: null')
if (gm.state.title !== 'Merry Doomsday') fail(`title is ${gm.state.title}`)
if ('nextGame' in gm.state) fail('nextGame is still in the state')

// ---- hero login ----
const gmPlayer = id => gm.state.players.find(p => p.id === id)
if (gmPlayer('p0')?.heroId !== 'spider-man') fail(`Anmol's hero is ${gmPlayer('p0')?.heroId}`)
if (gmPlayer('p0').teamId !== teams[0].id || phones[0].state.you.teamId !== teams[0].id) fail('Spider-Man did not auto-join the Avengers')
if (phones[0].state.you.heroId !== 'spider-man') fail('you.heroId missing')
if (!teams[0].members.some(m => m.id === 'p0' && m.heroId === 'spider-man')) fail('team members[] missing heroId')
if (phones.slice(1).some(p => p.state.you.teamId || p.state.you.heroId)) fail('a no-card phone got a team or hero')
async function helloError(hello) {
  const c = client(hello)
  const err = await c.ready.then(() => null, e => e.message)
  c.s.disconnect()
  return err
}
let err = await helloError({ role: 'player', code: 'DOOM', playerId: 'thief', name: 'Thief', heroId: 'spider-man' })
if (err !== 'Spider-Man is already taken by Anmol') fail(`taken hero: got ${err}`)
err = await helloError({ role: 'player', code: 'DOOM', playerId: 'ghost', name: 'Ghost', heroId: 'batman' })
if (err !== "That character isn't in tonight's deck") fail(`unknown hero: got ${err}`)
// a re-hello without the key (old phone) keeps the hero
await new Promise(res => phones[0].s.emit('hello', { role: 'player', code: 'DOOM', playerId: 'p0', name: 'Anmol' }, res))
await wait(50)
if (gmPlayer('p0')?.heroId !== 'spider-man' || gmPlayer('p0').teamId !== teams[0].id) fail('re-hello without heroId lost the hero/team')
if (gm.state.players.some(p => p.id === 'thief' || p.id === 'ghost')) fail('rejected hello added a player')

const rosterRes = await fetch(`${URL}/api/roster`).catch(e => fail(`roster: ${e.message}`))
if (rosterRes.headers.get('access-control-allow-origin') !== '*') fail('roster is missing CORS header')
const roster = await rosterRes.json()
if (roster.code !== 'DOOM' || roster.players.length !== names.length) fail(`roster wrong: ${JSON.stringify(roster)}`)
if (!roster.players.some(p => p.id === 'p0' && p.name === 'Anmol' && p.heroId === 'spider-man')) fail('roster does not list Anmol as Spider-Man')

await wait(300) // debounced snapshot
const snap = JSON.parse(fs.readFileSync(STATE, 'utf8'))
if (snap.players.find(p => p.id === 'p0')?.heroId !== 'spider-man') fail('heroId not in the snapshot')
const plan = [0, 0, 1, 1, 2]
for (let i = 0; i < phones.length; i++) {
  const r = await phones[i].act('join-team', { teamId: teams[plan[i]].id })
  if (r?.error) fail(`join: ${r.error}`)
}
await wait(100)
if (gm.state.questions.clueCount !== 40) fail(`expected 40 clues, got ${gm.state.questions.clueCount}`)
let r = await gm.act('start-game')
if (r?.error) fail(`start: ${r.error}`)
await wait(100)

let played = 0, stones = 0, stoneTiles = 0
async function stoneVote() {
  const g = gm.state.game
  if (tv.state.game.active.answer) fail('stone answer leaked to TV during the vote')
  if (!tv.state.game.active.prompt) fail('two-step stone tile should show its prompt in the vote')
  const picking = g.pickingTeamId
  const voters = phones.filter(p => p.state.you.teamId !== picking)
  const cand = g.vote.candidates[0].id
  const onTeam = phones.find(p => p.state.you.teamId === picking)
  if (!(await onTeam.act('vote', { candidateId: cand }))?.error) fail('picking team was allowed to vote')
  for (const v of voters) { const e = await v.act('vote', { candidateId: cand }); if (e?.error) fail(`vote: ${e.error}`) }
  await wait(40)
  const before = gm.state.teams.find(t => t.id === picking).score
  const r = await gm.act('close-vote'); if (r?.error) fail(`close-vote: ${r.error}`)
  await wait(40)
  if (gm.state.game.lastResult?.stone == null) fail('no stone result')
  if (gm.state.teams.find(t => t.id === picking).score !== before) fail('a two-step stone must not score twice')
  stones++
}

const firstShot = { right: 0, wrong: 0, pass: 0, skip: 0 }
for (let ci = 0; ci < 8; ci++) {
  for (let i = 0; i < 5; i++) {
    r = await gm.act('select', { cat: ci, idx: i }); if (r?.error) fail(`select ${ci}/${i}: ${r.error}`)
    await wait(40)
    const g = gm.state.game
    {
      if (g.stage !== 'clue') fail(`unexpected stage ${g.stage}`)
      if (g.active.stone) stoneTiles++
      if (tv.state.game.active.answer) fail('answer leaked to TV before reveal')
      if (!g.firstShot) fail('picking team should get the first shot')
      const picker = g.pickingTeamId
      const score = id => gm.state.teams.find(t => t.id === id).score
      const pickerPhone = phones.find(p => p.state.you.teamId === picker)
      const out = new Set(g.sittingOutIds)
      const otherPhone = phones.find(p => p.state.you.teamId !== picker && !out.has(p.state.you.id))
      if (!(await pickerPhone.act('buzz'))?.error) fail('buzz allowed during the first shot')
      const before = score(picker)
      const mode = played % 4
      if (mode === 0) { // first shot right: points, same team picks again
        await gm.act('judge', { correct: true }); await wait(30)
        if (gm.state.game.stage !== 'reveal' || score(picker) !== before + g.active.value || gm.state.game.pickingTeamId !== picker) fail('first shot right')
        firstShot.right++
      } else if (mode === 1 || mode === 2) { // wrong (−half) or pass (free): buzzers open to the others only
        await gm.act(mode === 1 ? 'judge' : 'pass', { correct: false }); await wait(30)
        const want = mode === 1 ? before - Math.floor(g.active.value / 2) : before
        if (gm.state.game.stage !== 'buzz' || score(picker) !== want) fail(`first shot ${mode === 1 ? 'wrong' : 'pass'}: stage ${gm.state.game.stage}, score ${score(picker)} want ${want}`)
        if (!(await pickerPhone.act('buzz'))?.error) fail('picking team buzzed after missing its first shot')
        if (!otherPhone) fail('no other team to buzz')
        r = await otherPhone.act('buzz'); if (r?.error) fail(`steal buzz: ${r.error}`)
        await wait(30)
        await gm.act('judge', { correct: true }); await wait(30)
        if (gm.state.game.pickingTeamId !== otherPhone.state.you.teamId) fail('a steal should hand the pick to the stealing team')
        mode === 1 ? firstShot.wrong++ : firstShot.pass++
      } else { // GM skips the first shot: buzzers open to everyone
        await gm.act('open-buzzers'); await wait(30)
        r = await pickerPhone.act('buzz'); if (r?.error) fail(`buzz after skip: ${r.error}`)
        await wait(30)
        await gm.act('judge', { correct: false }); await wait(30)
        if (gm.state.game?.stage === 'buzz') { await gm.act('nobody'); await wait(30) }
        firstShot.skip++
      }
    }
    if (gm.state.game.stage === 'stone') await stoneVote()
    played++
    await gm.act('back-to-board'); await wait(30)
  }
}
await wait(100)
if (gm.state.phase !== 'end') fail(`phase is ${gm.state.phase}, expected end`)
const held = gm.state.stones.filter(s => s.holder).length
if (stoneTiles !== 6) fail(`expected 6 stone tiles, played ${stoneTiles}`)
if (!stones || held !== stones) fail(`stone votes ${stones} should match holders ${held} (and at least one)`)
for (const id of ['first-shot', 'steal', 'stone']) if (!intros.has(id)) fail(`no pop-up card for ${id} (saw ${[...intros]})`)
if (!heldBuzzes) fail('no buzz was held back by a pop-up card')
if (Object.values(firstShot).some(n => !n)) fail(`first shot paths not all played: ${JSON.stringify(firstShot)}`)
console.log(`PASS: ${played} clues played, ${stones} of ${stoneTiles} stones claimed, first shots ${JSON.stringify(firstShot)}, cards: ${[...intros].join(', ')}, ${heldBuzzes} buzzes held for a card`)
for (const s of gm.state.stones) console.log(`  ${s.stone.padEnd(8)} ${s.holder?.name || "(unclaimed)"}`)
console.log('  scores:', gm.state.teams.map(t => `${t.name} ${t.score}`).join(', '))
cleanup(0)
