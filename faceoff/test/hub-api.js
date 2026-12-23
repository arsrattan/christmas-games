// The methods and options the party hub uses, without sockets: Room opts (teams, title, seed,
// wilds, stateFile), seedPlayer (before and during a game) and summary() through a whole game.
// Usage: node faceoff/test/hub-api.js
process.env.INTRO_MS = '0' // no pop-up card hold: this drives the engine straight through
import os from 'os'
import path from 'path'
import fs from 'fs'
import { Room } from '../server/room.js'

const STATE = path.join(os.tmpdir(), `faceoff-hub-api-${Date.now()}.json`)
const fail = msg => { console.error('FAIL:', msg); try { fs.unlinkSync(STATE) } catch {} ; process.exit(1) }
const eq = (a, b, what) => { if (JSON.stringify(a) !== JSON.stringify(b)) fail(`${what}: expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`) }

const nsp = { sockets: new Map() }
const teams = [
  { name: 'Avengers', color: '#d0433b', icon: '/icons/avengers.png' },
  { name: 'X-Men', color: '#e7b93c', icon: null },
]
const room = new Room(nsp, 'HUB', { title: 'Merry Face-Off', teams, sheetUrl: '', cardsCsv: '', stateFile: STATE, seed: 3, wilds: 4, cardsPerGame: 40, matching: 'forced' })
await room.loadCards()
if (room.cards.cards.length < 300) fail(`expected 300+ cards from the default file, got ${room.cards.cards.length}`)

// ---- opts ----
let st = room.publicState()
eq(st.teams, teams, 'state.teams')
eq(st.title, 'Merry Face-Off', 'state.title')
eq(st.cards.wilds, 4, 'wilds option')
eq(st.cards.perGame, 40, 'cardsPerGame option')
{
  const all = new Room(nsp, 'X', { sheetUrl: '', cardsCsv: '', cardsPerGame: 'all' })
  await all.loadCards()
  eq(all.publicState().cards.perGame, all.cards.cards.length, "cardsPerGame 'all' deals the whole pool")
}
eq(new Room(nsp, 'X').publicState().teams.map(t => t.name), ['Avengers', 'X-Men', 'Fantastic Four'], 'default teams from the factions')

// ---- seedPlayer before a game ----
eq(room.summary(), { status: 'not-started', headline: null, standings: [] }, 'summary with no game')
room.seedPlayer({ id: 'a', name: 'Marcus', heroId: 'thor' })
room.seedPlayer({ id: 'b', name: '  Priya  ', heroId: 'phoenix' })
room.seedPlayer({ id: 'c', name: 'Dom', heroId: null })
const a = room.players.get('a')
if (!a || a.connected !== false || a.socketId !== null) fail('seedPlayer should create a disconnected player with no socket')
eq(room.publicState().players.map(p => [p.id, p.name, p.heroId, p.connected]),
  [['a', 'Marcus', 'thor', false], ['b', 'Priya', 'phoenix', false], ['c', 'Dom', null, false]], 'seeded players, in seat order')
room.seedPlayer({ id: 'c', name: 'Dominic', heroId: 'thor' }) // rename + the hub moved thor to Dom
eq([room.players.get('c').name, room.players.get('c').heroId, room.players.get('a').heroId], ['Dominic', 'thor', null], 'seedPlayer update (hub wins a card)')
room.seedPlayer({ id: 'a', name: 'Marcus' }) // no heroId: keep
eq(room.players.get('a').heroId, null, 'seedPlayer without heroId keeps the card')
if (room.removePlayer('c') !== null || room.players.has('c')) fail('removePlayer on a never-connected player')
room.seedPlayer({ id: 'c', name: 'Dom', heroId: 'cyclops' })

// ---- a game: seeding mid-game adds a seat ----
if (room.startGame()) fail('start-game failed')
eq(room.game.seats.map(s => s.playerId), ['a', 'b', 'c'], 'seats follow seed order')
eq(room.summary().status, 'in-progress', 'summary during the game')
room.seedPlayer({ id: 'd', name: 'Leena', heroId: 'gambit' })
eq(room.game.seats.map(s => s.playerId), ['a', 'b', 'c', 'd'], 'late seed gets a seat at the end')
room.seedPlayer({ id: 'd', name: 'Leena' })
eq(room.game.seats.length, 4, 'seeding again does not add a second seat')
eq(room.game.totalCards, 44, '40 dealt categories + 4 wilds')

// ---- play it out on the engine ----
const g = room.game
for (let i = 0; !g.over; i++) {
  if (i > 3000) fail('game did not finish')
  const err = g.faceoff ? g.resolve(i % 3 ? g.faceoff.a : g.faceoff.b, g.faceoff.id) : g.flip(g.turnPlayerId)
  if (err) fail(`engine: ${err}`)
}
const sum = room.summary()
eq(sum.status, 'finished', 'summary after the game')
eq(sum.standings.length, 4, 'one standing per player')
if (!sum.standings.every(s => typeof s.name === 'string' && Number.isInteger(s.score) && Object.keys(s).length === 2)) fail('standings should be { name, score }')
const top = sum.standings[0].score
const winners = sum.standings.filter(s => s.score === top).map(s => s.name)
const want = winners.length === 1 ? `${winners[0]} wins with ${top} cards` : `${winners.slice(0, -1).join(', ')} & ${winners.at(-1)} tie with ${top} cards`
eq(sum.headline, want, 'headline')
room.checkEnd()
eq(room.phase, 'end', 'phase after checkEnd')
eq(room.summary().status, 'finished', 'summary in the end phase')

// ties read "A & B tie"
g.seats.forEach(s => { s.bonus = 0; s.won = [] })
g.seats[1].bonus = 9; g.seats[3].bonus = 9
eq(room.summary().headline, 'Priya & Leena tie with 9 cards', 'tie headline')
g.seats[3].bonus = 1
eq(room.summary().headline, 'Priya wins with 9 cards', 'single winner headline')

room.resetToLobby()
eq(room.summary().status, 'not-started', 'summary back in the lobby')

try { fs.unlinkSync(STATE) } catch {}
console.log(`PASS: hub API (teams, title, wilds, seedPlayer before/during a game, summary: "${sum.headline}")`)
