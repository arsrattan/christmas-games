// Free-play mode, engine only: nobody is told about matches, flips never stop, a claim moves a
// card only when the two showing gems really match, and the game ends once the deck is out and
// no matches are left. Usage: npm run faceoff:free-test
import { FaceoffGame } from '../server/game.js'
import { loadCards } from '../server/cards.js'

const fail = m => { console.error('FAIL:', m); process.exit(1) }
const { cards } = await loadCards({})
if (cards.length < 100) fail(`only ${cards.length} cards loaded`)
const ids = ['a', 'b', 'c', 'd', 'e']
const g = FaceoffGame.create({ cards, playerIds: ids, seed: 'free-1', wilds: 6, deal: 60 })
if (!g.free) fail('free mode should be the default')
const name = id => id.toUpperCase()
let claims = 0, rejects = 0, guard = 0
while (!g.over && guard++ < 2000) {
  const st = g.publicState(name, () => true)
  if (st.faceoff) fail('free mode must never announce a face-off')
  // every so often, play out one real match and try one fake one
  const showing = g.seats.filter(s => g.top(s))
  let played = false
  for (let i = 0; i < showing.length && !played; i++) for (let j = i + 1; j < showing.length && !played; j++) {
    const A = showing[i], B = showing[j]
    if (g.matches(g.top(A).symbol, g.top(B).symbol)) {
      const err = g.claim(A.playerId, B.playerId)
      if (err) fail(`real match rejected: ${err}`)
      claims++; played = true
    } else if (rejects < 5) {
      if (!g.claim(A.playerId, B.playerId)) fail('a non-matching claim was accepted')
      rejects++
    }
  }
  if (played) continue
  if (!g.deck.length) break
  g.intro = null // the one-time explainer card (first wild) holds flips for a few seconds; skip it here
  const err = g.flip(g.turnPlayerId)
  if (err) fail(`flip refused with no face-off pending: ${err}`)
}
if (!g.over) fail('game should end once the deck is out and no matches are left')
if (!claims) fail('no matches were ever claimed')
g.check()
console.log(`PASS: free play: ${g.stats.flips} flips, ${claims} claimed face-offs, ${rejects} fake claims refused, never a pop-up`)
