// Auto host, end to end against a live server with short timers: no GM taps at all.
// The TV and 4 phones play several clues: the board times out and auto-picks, buzzers open on
// their own, phones submit typed answers (one right, one wrong, one no answer), stone votes
// close themselves, reveals return to the board. Plus unit checks for the local answer matcher.
// Usage: npm run jeopardy:auto-test   (no ANTHROPIC_API_KEY needed; only local matching is used)
import { spawn } from 'child_process'
import { io } from 'socket.io-client'
import os from 'os'
import path from 'path'
import fs from 'fs'
import { localMatch, normalize } from '../server/judge.js'

const fail = m => { console.error('FAIL:', m); cleanup(1) }
let server
function cleanup(code) { server?.kill(); try { fs.unlinkSync(STATE) } catch {} ; process.exit(code) }

// ---- matcher ----
const yes = [['What is Mjolnir?', 'mjolnir'], ['Who is Thanos?', "it's thanos"], ['What is Koi... Mil Gaya?', 'koi mil gaya'],
  ['Who is SpongeBob SquarePants?', 'spongebob squarepants'], ['What is Wakanda?', 'wakanda'], ['What is Delhi-6 (2009)?', 'delhi 6'],
  ['Who is James Buchanan Barnes?', 'james buchanan barns']]
for (const [a, g] of yes) if (localMatch(a, g) !== 'yes') { console.error(`FAIL: "${g}" should match "${a}" (normalized ${normalize(a)} / ${normalize(g)})`); process.exit(1) }
if (localMatch('Who is Thanos?', 'loki') === 'yes') { console.error('FAIL: loki matched thanos'); process.exit(1) }
if (localMatch('Who is Thanos?', '') !== 'no') { console.error('FAIL: an empty answer should be no'); process.exit(1) }

// ---- live game ----
const PORT = 3988
const STATE = path.join(os.tmpdir(), `doom-auto-${Date.now()}.json`)
const wait = ms => new Promise(r => setTimeout(r, ms))
server = spawn(process.execPath, ['jeopardy/server/index.js'], {
  env: { ...process.env, PORT: String(PORT), ROOM_CODE: 'AUTO', STATE_FILE: STATE, SHEET_CSV_URL: '', AUTO_HOST: '1', ANTHROPIC_API_KEY: '',
    INTRO_MS: '0', AUTO_PICK_MS: '1000', AUTO_READ_MIN_MS: '1000', AUTO_WORD_MS: '50', AUTO_BUZZ_MS: '1000', AUTO_ANSWER_MS: '1500', AUTO_VOTE_MS: '1500', AUTO_REVEAL_MS: '1000' },
  stdio: ['ignore', 'pipe', 'inherit'],
})
await new Promise((res, rej) => {
  server.stdout.on('data', d => { if (process.env.DEBUG) process.stdout.write(`[server] ${d}`); if (String(d).includes('server on')) res() })
  setTimeout(() => rej(new Error('server did not start')), 8000)
}).catch(e => fail(e.message))

function client(hello) {
  const s = io(`http://localhost:${PORT}/jeopardy`, { transports: ["websocket"] })
  const c = { s, state: null }
  s.on('state', st => { c.state = st })
  c.ready = new Promise((res, rej) => s.on('connect', () => s.emit('hello', hello, a => (a?.error ? rej(new Error(a.error)) : res()))))
  c.act = (type, payload) => new Promise(res => s.emit('action', { type, payload }, res))
  return c
}
const gm = client({ role: 'gm' }) // only used to start the game and read answers; it never judges
const names = ['Asha', 'Dev', 'Mira', 'Kabir']
const phones = names.map((name, i) => client({ role: 'player', code: 'AUTO', playerId: `a${i}`, name }))
const dbg = m => process.env.DEBUG && console.log('[test]', m)
dbg('connecting')
await Promise.all([gm.ready, ...phones.map(p => p.ready)]).catch(e => fail(e.message))
dbg('connected')
await wait(200)
const teams = gm.state.teams.filter(t => ['Avengers', 'X-Men'].includes(t.name))
for (let i = 0; i < phones.length; i++) await phones[i].act('join-team', { teamId: teams[i % 2].id })
await wait(100)
dbg(`joined: ${JSON.stringify(gm.state?.auto)}`)
if (!gm.state.auto?.on) fail('auto host should be on from AUTO_HOST=1')
if ((await gm.act('start-game'))?.error) fail('start')

const until = async (fn, ms = 8000, what = 'condition') => {
  const end = Date.now() + ms
  while (Date.now() < end) { if (fn()) return; await wait(50) }
  fail(`timed out waiting for ${what} (stage ${gm.state.game?.stage}, auto ${JSON.stringify(gm.state.auto)})`)
}
const seen = { autoPick: 0, right: 0, wrong: 0, timeout: 0, nobody: 0, vote: 0 }
const stage = () => gm.state.game?.stage
let rounds = 0
while (rounds < 7 && gm.state.phase === 'game') {
  await until(() => stage() === 'board', 8000, 'board')
  const before = gm.state.game.board.flatMap(c => c.clues).filter(c => c.done).length
  await until(() => stage() !== 'board', 4000, 'auto pick') // nobody picks on a phone
  seen.autoPick++
  const g = gm.state.game
  const plan = rounds % 4
  if (process.env.DEBUG) console.log(`round ${rounds} plan ${plan} stage ${stage()} ${gm.state.game.active?.category} ${gm.state.game.active?.value}`)
  if (stage() === 'clue') {
    await until(() => stage() === 'buzz', 6000, 'buzzers to open by themselves')
    if (plan === 3) { // nobody buzzes
      await until(() => stage() === 'reveal', 4000, 'no-buzz timeout'); seen.nobody++
    } else {
      const buzzer = phones[rounds % phones.length]
      if ((await buzzer.act('buzz'))?.error) fail('buzz')
      await until(() => stage() === 'answering', 2000, 'answering')
      const right = gm.state.secret.answer
      if (plan === 0) {
        if (!(await phones.find(p => p !== buzzer).act('answer', { text: 'x' }))?.error) fail('a non-buzzer could answer')
        const r = await buzzer.act('answer', { text: right }); if (r?.error) fail(`answer: ${r.error}`)
        await until(() => gm.state.auto.answer?.status === 'right', 3000, 'right verdict'); seen.right++
      } else if (plan === 1) {
        await buzzer.act('answer', { text: 'definitely not it zzz' })
        await until(() => gm.state.auto.answer?.status === 'wrong', 3000, 'wrong verdict'); seen.wrong++
      } else {
        await until(() => gm.state.auto.answer?.status === 'wrong' || stage() === 'buzz', 4000, 'answer timeout'); seen.timeout++
      }
    }
  }
  if (stage() === 'stone') { await until(() => stage() === 'reveal', 4000, 'vote to close itself'); seen.vote++ }
  // any remaining buzz/answer stages run out on their own
  await until(() => stage() === 'reveal' || stage() === 'stone', 9000, 'reveal')
  if (stage() === 'stone') { await until(() => stage() === 'reveal', 4000, 'vote to close itself'); seen.vote++ }
  await until(() => stage() === 'board' || gm.state.phase === 'end', 4000, 'back to board')
  const after = gm.state.game?.board.flatMap(c => c.clues).filter(c => c.done).length ?? before + 1
  if (after !== before + 1) fail(`one tile should be done per round (${before} → ${after})`)
  rounds++
}
// a stone tile: answer it right, then the vote has to close by itself (Road to Avengers 400 = Space)
await until(() => stage() === 'board', 8000, 'board before the stone tile')
if ((await gm.act('select', { cat: 0, idx: 3 }))?.error) fail('select the stone tile')
await until(() => stage() === 'buzz', 6000, 'stone tile buzzers')
const sb = phones[0]
await sb.act('buzz'); await until(() => stage() === 'answering', 2000, 'stone answering')
await sb.act('answer', { text: gm.state.secret.answer })
await until(() => stage() === 'stone', 3000, 'stone vote after a right answer')
const team = gm.state.game.pickingTeamId
for (const p of phones.filter(p => p.state.you.teamId !== team)) await p.act('vote', { candidateId: sb.state.you.id })
await until(() => stage() === 'reveal', 5000, 'vote to close once everyone voted')
if (!gm.state.stones.find(x => x.stone === 'Space')?.holder) fail('Space Stone should be held after the auto vote')
seen.vote++
for (const k of ['autoPick', 'right', 'wrong', 'timeout', 'nobody', 'vote']) if (!seen[k]) fail(`never saw ${k}: ${JSON.stringify(seen)}`)
// the GM can switch it off
await gm.act('auto-host', { on: false }); await wait(100)
if (gm.state.auto.on) fail('GM could not switch the auto host off')
console.log(`PASS: auto host ran ${rounds} clues with no GM taps: ${JSON.stringify(seen)}`)
cleanup(0)
