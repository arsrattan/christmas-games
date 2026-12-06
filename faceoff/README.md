# Multiverse Face-Off

A fast, loud category card game for the TV and everyone's phones. Flip a card, and if your gem
matches someone else's, you both race to shout an example of the **other** person's category.
Same stack and look as [MCU Jeopardy](../jeopardy/): Express + Socket.IO serving a React/Vite client.

Tonight it normally runs **inside the party hub** (`party/`): one server, one URL, players register
once there, and the GM launches Face-Off from the hub. It still runs **standalone** too
(`npm run faceoff:start`), with its own join screen. Either way all game traffic is on the
Socket.IO namespace `/faceoff`.

## Views

| URL | Who | What |
|---|---|---|
| `/host` | TV | Lobby with join URL and code; in game, a card table: every player's seat around an oval (turn order runs clockwise from the top; sized to fit up to ~20 on a 16:9 screen), the draw deck with its count and the active wild card in the middle, a card flying from the deck to whoever flips, and the full-screen **FACE-OFF** splash showing what each player must name. Final standings with the Santa Cup banner. |
| `/gm` | Game master | Two big "X wins" buttons per face-off (pinned to the bottom of the phone), skip, undo, flip for a player whose phone died, pause, end early, ±1 scores, kick, reset. |
| `/` | Phones | Join (standalone: room code, name + character card), your card, a big **Flip** button on your turn, and during your face-off the category you need plus **They got me**. Keeps the screen awake. |

## Logging in

In the hub, everyone registers once (name + the character card they were dealt at the door) and the
hub seeds them into Face-Off (`room.seedPlayer`), in registration order. Phones switch into the game
already logged in.

Standalone, a phone types the room code and a name and picks its card (or "I didn't get a card").
Cards already held by someone in the room are hidden, and the server refuses a taken card, a card
that was never printed, or a name someone here already has. The GM can clear a player's card.
The card's metadata (faction, Civil War side, White Elephant power) comes from
[`shared/heroes.js`](../shared/heroes.js), which `npm run heroes:check` keeps in sync with the
printed cards.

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

Late arrivals (joining, or registered in the hub mid-game) get a seat at the end of the rotation.
A kicked player's cards leave the game.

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

- 375 original categories ship with the game. Each game deals a random 100 of them (plus the
  wilds), so back-to-back games feel different; `cardsPerGame` / `CARDS_PER_GAME` changes that.
- `symbol` is optional: blanks are spread across the 8 gems as evenly as possible (round-robin over a shuffled deck). Symbol names also accept
  aliases such as `triangle`, `circle`, `pear`.
- Set `SHEET_CSV_URL` to a Google Sheet with the same two columns to add group in-jokes from your
  phone (File → Share → Publish to web → CSV). Then tap **Reload cards** in the GM lobby. If the
  sheet can't be loaded, the file is used instead.

## Settings

Standalone reads env vars. In the hub, `new Room(nsp, code, opts)` takes the same settings as
options (from `party.config.yaml`); any option left out falls back to the env var, then the default.

| Env var | Room option | Default | |
|---|---|---|---|
| `PORT` | (hub's port) | `3003` | |
| `ROOM_CODE` | `code` (2nd argument) | `FACE` | |
| `TITLE` | `title` | `Multiverse Face-Off` | Shown on every screen; the last word is the gold one |
| | `teams` | the three factions, no icons | `[{ name, color, icon }]`: a hero's faction (`Avengers`, `X-Men`, `Fantastic Four`) picks its color and icon on the TV and phone. Display only |
| `SHEET_CSV_URL` | `sheetUrl` | (none) | Google Sheet CSV, tried before the file. `''` means no sheet |
| `CARDS_CSV` | `cardsCsv` | `faceoff/content/cards.csv` | Relative paths are from the repo root |
| `WILDS` | `wilds` | `6` | Wild cards per deck (0–12) |
| `CARDS_PER_GAME` | `cardsPerGame` | `100` | Categories dealt into each game, picked at random from the whole list (fresh every game). `all` or `0` uses every card |
| `SEED` | `seed` | (random) | Fixed shuffle, for rehearsals and the smoke test |
| `STATE_FILE` | `stateFile` | `faceoff/.data/state.json` | Players and the whole game survive a restart; a restored game comes back **paused** |

The hub also calls `room.seedPlayer({ id, name, heroId })`, `room.removePlayer(id)`,
`room.summary()` (`{ status: 'not-started' | 'in-progress' | 'finished', headline, standings }`,
e.g. `'Marcus wins with 9 cards'`), `room.loadCards()` and `room.sync()`, and wires the socket
handlers with `wire(nsp, room)` from `server/sockets.js`.

## Run it

```bash
npm install
npm run faceoff:build
npm run faceoff:start            # http://localhost:3003  (/host, /gm, /)
npm run faceoff:dev              # hot reload on :5175
npm run faceoff:smoke            # plays a whole deck with 6 simulated phones, prints PASS
node faceoff/test/hub-api.js     # the hub's options and methods, no server needed
```

**Rehearse as GM:** start the server with `SEED=1`, then run
`node faceoff/test/stage.js --players 10 --humans 1`. It seats 10 bots and waits for your phone to
join, then plays until you're in a face-off. Add `--hold table` to stop between face-offs, or
`--cascade` to hold on a cascade. Against the hub, add `--url <hub URL> --code <room code>`
(`--ns` defaults to `/faceoff`).

## Files

```
server/index.js     standalone server: Express + Socket.IO (/faceoff), /api/roster, serves client/dist
server/sockets.js   wire(nsp, room): the hello / action / disconnect handlers
server/room.js      players (seated in join order), logins + hero claims, actions, state sync, hub API
server/game.js      the engine: deck, flips, face-offs, cascades, wilds, undo/skip (pure, JSON)
server/cards.js     CSV / Google Sheet loader
server/persist.js   crash-insurance snapshot
client/src/         Host.jsx (TV), GM.jsx, Player.jsx (phones), Gem.jsx, theme.css
test/smoke.js       full simulated game: npm run faceoff:smoke
test/hub-api.js     Room options, seedPlayer and summary() without sockets
test/stage.js       stage a live table for rehearsals and screenshots
```

The draw pile never leaves the server: clients get only the deck count and each player's top card.
The smoke test checks every payload any client received.
