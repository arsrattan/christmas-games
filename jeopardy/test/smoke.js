// Plays a full Merry Doomsday Jeopardy game against a live server: GM + 5 phones on the
// default faction teams, every clue (normal + all six Infinity Stone votes) to the end.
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
  env: { ...process.env, PORT: String(PORT), ROOM_CODE: 'DOOM', STATE_FILE: STATE, SHEET_CSV_URL: '' },
  stdio: ['ignore', 'pipe', 'inherit'],
})
function cleanup(code) { server.kill(); try { fs.unlinkSync(STATE) } catch {} ; process.exit(code) }
await new Promise((res, rej) => {
  server.stdout.on('data', d => { process.stdout.write(`[server] ${d}`); if (String(d).includes('server on')) res() })
  setTimeout(() => rej(new Error('server did not start')), 8000)
}).catch(e => fail(e.message))

function client(hello) {
  const s = io(URL, { transports: ['websocket'] })
  const c = { s, state: null }
  s.on('state', st => { c.state = st })
  c.ready = new Promise((res, rej) => s.on('connect', () => s.emit('hello', hello, a => (a?.error ? rej(new Error(a.error)) : res()))))
  c.act = (type, payload) => new Promise(res => s.emit('action', { type, payload }, res))
  return c
}

const gm = client({ role: 'gm' })
const tv = client({ role: 'host' })
const names = ['Anmol', 'Shanaya', 'Arav', 'Jess P.', 'Dom']
const phones = names.map((name, i) => client({ role: 'player', code: 'DOOM', playerId: `p${i}`, name }))
await Promise.all([gm.ready, tv.ready, ...phones.map(p => p.ready)]).catch(e => fail(e.message))
await wait(200)

const teams = gm.state.teams
if (teams.map(t => t.name).join('|') !== 'Avengers|X-Men|Fantastic Four') fail(`default teams wrong: ${teams.map(t => t.name)}`)
const plan = [0, 0, 1, 1, 2]
for (let i = 0; i < phones.length; i++) {
  const r = await phones[i].act('join-team', { teamId: teams[plan[i]].id })
  if (r?.error) fail(`join: ${r.error}`)
}
await wait(100)
if (gm.state.questions.clueCount !== 30) fail(`expected 30 clues, got ${gm.state.questions.clueCount}`)
let r = await gm.act('start-game')
if (r?.error) fail(`start: ${r.error}`)
await wait(100)

let played = 0, stones = 0
for (let ci = 0; ci < 6; ci++) {
  for (let i = 0; i < 5; i++) {
    r = await gm.act('select', { cat: ci, idx: i }); if (r?.error) fail(`select ${ci}/${i}: ${r.error}`)
    await wait(40)
    const g = gm.state.game
    if (g.stage === 'stone') {
      if (tv.state.game.active.answer) fail('stone answer leaked to TV')
      const picking = g.pickingTeamId
      const voters = phones.filter(p => p.state.you.teamId !== picking)
      const cand = g.vote.candidates[0].id
      const onTeam = phones.find(p => p.state.you.teamId === picking)
      if (!(await onTeam.act('vote', { candidateId: cand }))?.error) fail('picking team was allowed to vote')
      for (const v of voters) { const e = await v.act('vote', { candidateId: cand }); if (e?.error) fail(`vote: ${e.error}`) }
      await wait(40)
      r = await gm.act('close-vote'); if (r?.error) fail(`close-vote: ${r.error}`)
      await wait(40)
      if (gm.state.game.lastResult?.stone == null) fail('no stone result')
      stones++
    } else {
      if (g.stage !== 'clue') fail(`unexpected stage ${g.stage}`)
      if (tv.state.game.active.answer) fail('answer leaked to TV before reveal')
      await gm.act('open-buzzers'); await wait(30)
      const buzzer = phones[(ci + i) % phones.length]
      r = await buzzer.act('buzz'); if (r?.error) fail(`buzz: ${r.error}`)
      await wait(30)
      await gm.act('judge', { correct: (i % 2) === 0 }); await wait(30)
      if (gm.state.game?.stage === 'buzz') { await gm.act('nobody'); await wait(30) }
    }
    played++
    await gm.act('back-to-board'); await wait(30)
  }
}
await wait(100)
if (gm.state.phase !== 'end') fail(`phase is ${gm.state.phase}, expected end`)
const held = gm.state.stones.filter(s => s.holder).length
if (stones !== 6 || held !== 6) fail(`expected 6 stone votes / 6 holders, got ${stones} / ${held}`)
console.log(`PASS: ${played} clues played, ${stones} stones awarded:`)
for (const s of gm.state.stones) console.log(`  ${s.stone.padEnd(8)} ${s.holder.name}`)
console.log('  scores:', gm.state.teams.map(t => `${t.name} ${t.score}`).join(', '))
cleanup(0)
