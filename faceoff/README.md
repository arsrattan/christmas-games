# Multiverse Face-Off

A fast, loud category card game for the TV and everyone's phones. Flip a card, and if your gem
matches someone else's, you both race to shout an example of the **other** person's category.
Same stack and look as [MCU Jeopardy](../jeopardy/): one Node process (Express + Socket.IO)
serving a React/Vite client.

## Views

| URL | Who | What |
|---|---|---|
| `/host` | TV | Lobby with join URL and code; in game, every player's showing card (up to 15 on a 16:9 screen), whose turn it is, the active wild, and the full-screen **FACE-OFF** splash showing what each player must name. Final standings with the Santa Cup banner. |
| `/gm` | Game master | Two big "X wins" buttons per face-off (pinned to the bottom of the phone), skip, undo, flip for a player whose phone died, pause, end early, ±1 scores, kick, reset. |
| `/` | Phones | Log in (tap your name, or name + character card), your card, a big **Flip** button on your turn, and during your face-off the category you need plus **They got me**. Keeps the screen awake. |

## Logging in (once a night)

Everyone logs in once at the start of the night in Jeopardy: they type their name and pick the
character card they were dealt at the door. Taken cards are hidden. The card's metadata (faction,
Civil War side, White Elephant power) comes from [`shared/heroes.js`](../shared/heroes.js),
which `npm run heroes:check` keeps in sync with the printed cards.

Face-Off picks that login up two ways:

- **Tap your name.** With `ROSTER_URL` pointing at the Jeopardy service, Face-Off pulls tonight's
  roster from `ROSTER_URL/api/roster`. The phone join screen lists everyone who isn't already in,
  as "Anmol · Spider-Man", and one tap logs them in with the same player id and card.
  Cards claimed in Jeopardy stay reserved for their owners.
- **The Next game button.** With `FACEOFF_URL` set on the Jeopardy service, Jeopardy's end screen
  shows "Next game: Multiverse Face-Off →", which links to `/?code=FACE&pid=…&name=…&hero=…` and
  logs the phone straight in.

Anyone new taps **I'm not on the list**, then types a name and picks a card (or "I didn't get a card").
Without `ROSTER_URL`, Face-Off just runs on its own roster.

## Rules (as the app runs them)

1. Players sit in join order. On your turn, tap **Flip**: the top card of the shared deck goes
   face up on your pile. Only each player's top card is showing.
2. **Face-off:** two showing cards with the same gem (or the two gems on the active wild) face off.
   Each player shouts an example of the *other* player's category. The GM taps the winner (or the
   loser taps **They got me**, twice to confirm).
3. The winner takes the loser's top card (1 point each). The loser's next card is now showing and
   can set off another face-off, a **cascade**. Cascades resolve automatically, one at a time,
   starting from the player who just flipped. No one flips until they're done.
4. **Wilds** (6 per deck) go to the center and replace the previous wild. While a wild is active,
   its two gems count as a match. Whoever flipped it flips again.
5. The game ends when the deck is empty and no face-off is pending. Most cards wins.
   **Santa Cup: +5 to the winner.**

GM judgment calls the app supports:

- **Skip** a face-off: no card moves, and those two exact cards won't face off again.
- **Undo** the last result: works until the next flip, even from the end screen. After a flip, use ±1.
- **Flip for** the current player, if their phone died.

Late arrivals get a seat at the end of the rotation. A kicked player's cards leave the game.

## The eight gems

Square cut, marquise, teardrop, round, hexagon, oval, trillion and star. Each is an original SVG
shape with its own color (see `client/src/Gem.jsx`). The shapes alone are enough to tell them
apart, so color-blind players aren't stuck.

## Cards

`content/cards.csv`:

```
category,symbol
A Christmas movie,
Something Doctor Doom would ban,star
```

- 96 original categories ship with the game. `symbol` is optional: blanks are spread across the
  8 gems as evenly as possible (round-robin over a shuffled deck). Symbol names also accept
  aliases such as `triangle`, `circle`, `pear`.
- Set `SHEET_CSV_URL` to a Google Sheet with the same two columns to add group in-jokes from your
  phone (File → Share → Publish to web → CSV). Then tap **Reload cards** in the GM lobby. If the
  sheet can't be loaded, the file is used instead.

## Settings (env)

| Var | Default | |
|---|---|---|
| `PORT` | `3003` | |
| `ROOM_CODE` | `FACE` | |
| `ROSTER_URL` | (none) | Base URL of the Jeopardy service, for tonight's logins |
| `SHEET_CSV_URL` | (none) | Google Sheet CSV, tried before the file |
| `CARDS_CSV` | `faceoff/content/cards.csv` | |
| `WILDS` | `6` | Wild cards per deck (0–12) |
| `SEED` | (random) | Fixed shuffle, for rehearsals and the smoke test |
| `STATE_FILE` | `faceoff/.data/state.json` | Players and the whole game survive a restart; a restored game comes back **paused** |

## Run it

```bash
npm install
npm run faceoff:build
npm run faceoff:start            # http://localhost:3003  (/host, /gm, /)
npm run faceoff:dev              # hot reload on :5175
npm run faceoff:smoke            # plays a whole deck with 6 simulated phones, prints PASS
```

**Rehearse as GM:** start the server with `SEED=1`, then run
`node faceoff/test/stage.js --players 10 --humans 1`. It seats 10 bots and waits for your phone to
join, then plays until you're in a face-off. Add `--hold table` to stop between face-offs, or
`--cascade` to hold on a cascade.

## Files

```
server/index.js     Express + Socket.IO, /api/roster, serves client/dist
server/room.js      players (seated in join order), logins + hero claims, actions, state sync
server/game.js      the engine: deck, flips, face-offs, cascades, wilds, undo/skip (pure, JSON)
server/roster.js    tonight's roster from the Jeopardy service (ROSTER_URL)
server/cards.js     CSV / Google Sheet loader
server/persist.js   crash-insurance snapshot
client/src/         Host.jsx (TV), GM.jsx, Player.jsx (phones), Gem.jsx, theme.css
test/smoke.js       full simulated game: npm run faceoff:smoke
test/stage.js       stage a live table for rehearsals and screenshots
```

The draw pile never leaves the server: clients get only the deck count and each player's top card.
The smoke test checks every payload any client received.
