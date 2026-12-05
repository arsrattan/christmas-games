// The Room API the party hub calls, without a server: opts (teams with icons, title, questions,
// stateFile), seedPlayer, removePlayer and summary(). Uses a fake namespace { sockets: new Map() }.
// Usage: node jeopardy/test/hub-api.js
process.env.INTRO_MS = '0' // no pop-up card hold: this drives the engine straight through
import os from 'os'
import path from 'path'
import fs from 'fs'
import { Room } from '../server/room.js'

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'doomsday-hub-'))
const cleanup = code => { fs.rmSync(tmp, { recursive: true, force: true }); process.exit(code) }
const fail = msg => { console.error('FAIL:', msg); cleanup(1) }
const ok = msg => console.log(`ok   ${msg}`)
const wait = ms => new Promise(r => setTimeout(r, ms))
const nsp = () => ({ sockets: new Map() })

// A sheet URL in the env must be ignored when opts.sheetUrl is ''.
process.env.SHEET_CSV_URL = 'http://127.0.0.1:9/never'

const TEAMS = [
  { name: 'Avengers', color: '#d0433b', icon: '/icons/avengers.svg' },
  { name: 'X-Men', color: '#e7b93c', icon: '/icons/xmen.svg' },
  { name: 'Fantastic Four', color: '#4a9fe8' },
]
const stateFile = path.join(tmp, 'state.json')
const opts = { title: 'Holiday Heroes', teams: TEAMS, sheetUrl: '', stateFile }
const room = new Room(nsp(), 'DOOM', opts)
const pub = () => room.publicState()
const team = name => pub().teams.find(t => t.name === name)

// ---- opts ----
if (pub().title !== 'Holiday Heroes') fail(`title: ${pub().title}`)
if (pub().teams.map(t => t.name).join('|') !== 'Avengers|X-Men|Fantastic Four') fail(`teams: ${pub().teams.map(t => t.name)}`)
if (team('Avengers').icon !== '/icons/avengers.svg' || team('X-Men').icon !== '/icons/xmen.svg') fail('team icons missing from public teams[]')
if (team('Fantastic Four').icon !== null) fail('a team without an icon should have icon: null')
ok('opts.title and opts.teams (with icons) show in public state')

const q = await room.loadQuestions()
if (q.source !== 'file' || q.categories.length !== 6 || q.error) fail(`sheetUrl '' should skip the env sheet: ${q.source} ${q.error}`)
ok("sheetUrl '' skips SHEET_CSV_URL, default questions file loads")

const csv = path.join(tmp, 'q.csv')
fs.writeFileSync(csv, 'category,value,question,answer,stone\nTest,100,Q1,A1,\nTest,200,Q2,A2,\n')
const small = new Room(nsp(), 'DOOM', { sheetUrl: '', questionsCsv: csv, stateFile: path.join(tmp, 'other.json'), dailyDoubles: 0 })
const sq = await small.loadQuestions()
if (sq.categories.length !== 1 || sq.categories[0].clues.length !== 2) fail(`questionsCsv not used: ${JSON.stringify(sq.categories)}`)
ok('opts.questionsCsv is used')

// ---- Name That Tune: an audio column plays a clip on the TV, the GM can replay / stop it ----
process.env.MUSIC_DIR = path.join(tmp, 'music')
fs.mkdirSync(path.join(process.env.MUSIC_DIR, 'tunes'), { recursive: true })
fs.writeFileSync(path.join(process.env.MUSIC_DIR, 'tunes', 'song one.mp3'), 'x')
const tuneCsv = path.join(tmp, 'tunes.csv')
fs.writeFileSync(tuneCsv, 'category,value,question,answer,song\nTunes,100,Name that tune!,One,tunes/song one.mp3\nTunes,200,Name that tune!,Two,https://example.com/two.mp3\nTunes,300,Name that tune!,Three,missing.mp3\n')
const tunes = new Room(nsp(), 'DOOM', { sheetUrl: '', questionsCsv: tuneCsv, stateFile: path.join(tmp, 'tunes.json'), dailyDoubles: 0 })
const tq = await tunes.loadQuestions()
const clips = tq.categories[0].clues.map(c => c.audio)
if (clips[0] !== '/music/tunes/song%20one.mp3' || clips[1] !== 'https://example.com/two.mp3' || clips[2] !== null) fail(`clips: ${JSON.stringify(clips)}`)
if (!String(tq.error || '').includes('missing.mp3')) fail(`no warning for the missing clip: ${tq.error}`)
tunes.seedPlayer({ id: 't1', name: 'Tess', heroId: 'spider-man' })
if (tunes.startGame()) fail('tunes: start')
const tg = () => tunes.publicState().game
if (tunes.game.select(0, 0)) fail('tunes: select')
if (tg().active.audio !== '/music/tunes/song%20one.mp3' || tg().tune?.cmd !== 'play') fail(`clip should autoplay: ${JSON.stringify(tg().tune)}`)
const n0 = tg().tune.n
if (tunes.game.tuneCmd('stop') || tg().tune.cmd !== 'stop' || tg().tune.n !== n0 + 1) fail('GM stop')
if (tunes.game.tuneCmd('play') || tg().tune.cmd !== 'play') fail('GM replay')
tunes.game.nobody(); tunes.game.backToBoard()
if (tg().tune !== null) fail('the clip should stop back on the board')
if (!tunes.game.tuneCmd('play')) fail('tune with no clue in play should be refused')
tunes.game.select(0, 2)
if (tg().active.audio !== null || tg().tune !== null) fail('a clue without a clip has no tune')
ok('Name That Tune: audio column (file in the music folder or URL) autoplays on the TV; GM replay/stop; missing file warns')

// ---- seedPlayer ----
room.seedPlayer({ id: 'p1', name: '  Anmol  ', heroId: 'spider-man' })
room.seedPlayer({ id: 'p2', name: 'Priya', heroId: 'wolverine' })
room.seedPlayer({ id: 'p3', name: 'Dom', heroId: null })
let p1 = pub().players.find(p => p.id === 'p1')
if (!p1 || p1.name !== 'Anmol' || p1.connected !== false || p1.heroId !== 'spider-man') fail(`seeded player wrong: ${JSON.stringify(p1)}`)
if (p1.teamId !== team('Avengers').id) fail('spider-man was not put on the Avengers')
if (!team('Avengers').members.some(m => m.id === 'p1' && !m.connected)) fail('Avengers members[] missing the offline player')
if (pub().players.find(p => p.id === 'p2').teamId !== team('X-Men').id) fail('wolverine not on X-Men')
if (pub().players.find(p => p.id === 'p3').teamId !== null) fail('a no-card player got a team')
ok('seedPlayer: spider-man joins the Avengers while disconnected; no-card player stays team-less')

room.seedPlayer({ id: 'p1', name: 'Anmol R', heroId: 'the-thing' })
p1 = pub().players.find(p => p.id === 'p1')
if (p1.name !== 'Anmol R' || p1.heroId !== 'the-thing' || p1.teamId !== team('Fantastic Four').id) fail(`lobby hero change: ${JSON.stringify(p1)}`)
if (room.players.size !== 3) fail('re-seed added a player')
room.seedPlayer({ id: 'p1', name: 'Anmol R' }) // no heroId key keeps the hero
if (room.players.get('p1').heroId !== 'the-thing') fail('seedPlayer without heroId dropped the hero')
room.seedPlayer({ id: 'p1', name: 'Anmol', heroId: 'spider-man' })
ok('seedPlayer updates name/hero and moves teams in the lobby')

room.seedPlayer({ id: 'p4', name: 'Ghost', heroId: 'nobody-real' })
if (room.players.get('p4').heroId !== null || room.players.get('p4').teamId !== null) fail('unknown hero should be dropped')
if (room.removePlayer('p4')) fail('removePlayer failed for a never-connected player')
if (room.players.has('p4')) fail('never-connected player not removed')
ok('removePlayer works for a never-connected player')

// ---- summary ----
let s = room.summary()
if (s.status !== 'not-started' || s.headline !== null) fail(`lobby summary: ${JSON.stringify(s)}`)
if (s.standings.map(x => x.name).join('|') !== 'Avengers|X-Men') fail(`standings should list only teams with members: ${JSON.stringify(s.standings)}`)
let err = await room.gmAction('start-game', {})
if (err) fail(`start-game: ${err}`)
if (room.summary().status !== 'in-progress' || room.summary().headline !== null) fail(`game summary: ${JSON.stringify(room.summary())}`)
await room.gmAction('adjust-score', { teamId: team('Avengers').id, delta: 1800 })
await room.gmAction('adjust-score', { teamId: team('X-Men').id, delta: 600 })
await room.gmAction('adjust-score', { teamId: team('Fantastic Four').id, delta: 5000 }) // empty team: ignored
err = await room.gmAction('end-game', {})
if (err) fail(`end-game: ${err}`)
s = room.summary()
if (s.status !== 'finished' || s.headline !== 'Avengers win with 1800') fail(`finished summary: ${JSON.stringify(s)}`)
if (JSON.stringify(s.standings) !== JSON.stringify([{ name: 'Avengers', score: 1800 }, { name: 'X-Men', score: 600 }])) fail(`standings: ${JSON.stringify(s.standings)}`)
await room.gmAction('adjust-score', { teamId: team('X-Men').id, delta: 1200 })
if (room.summary().headline !== 'Avengers & X-Men tie with 1800') fail(`tie headline: ${room.summary().headline}`)
ok(`summary: not-started → in-progress → finished, "${s.headline}", ties "${room.summary().headline}"`)

// ---- stateFile + restore keeps teams, config icons still apply ----
room.sync() // fake nsp: no sockets, only the debounced snapshot
await wait(350)
if (!fs.existsSync(stateFile)) fail('opts.stateFile was not written')
const snap = JSON.parse(fs.readFileSync(stateFile, 'utf8'))
for (const t of snap.teams) delete t.icon // a snapshot from before icons
fs.writeFileSync(stateFile, JSON.stringify(snap))
const again = new Room(nsp(), 'DOOM', { ...opts, teams: [{ name: 'Avengers', color: '#ff0000', icon: '/icons/new.svg' }, ...TEAMS.slice(1)] })
const av = again.publicState().teams.find(t => t.name === 'Avengers')
if (!again.restored || again.teams.size !== 3) fail(`restore: ${JSON.stringify(again.restored)} / ${again.teams.size} teams`)
if (av.icon !== '/icons/new.svg' || av.color !== '#ff0000' || av.score !== 1800) fail(`restored Avengers: ${JSON.stringify(av)}`)
if (!av.members.some(m => m.id === 'p1')) fail('restored Avengers lost Anmol')
ok('opts.stateFile written; restore keeps teams/scores and re-applies config color + icon')

console.log('PASS: hub API')
cleanup(0)
