# MCU Jeopardy: Merry Doomsday

Team Jeopardy for a living room. The TV shows the board, the game master (GM) runs it from a phone,
and everyone buzzes in from their own phone. Ported from the F-Town Friendsgiving module and
reskinned: Infinity Stones replace Daily Doubles.

Tonight it normally runs **inside the party hub** (`party/`): one server, one URL, players register once
in the hub (name + character card) and the GM launches Jeopardy from there. The hub mounts the same TV,
GM and phone views below and talks to the game over the `/jeopardy` Socket.IO namespace. It still runs
**standalone** too (`npm run jeopardy:start`), exactly as before.

## Views (standalone)

| URL | Who | What |
|---|---|---|
| `/host` | TV | Board, clues, stone votes, scores, who holds each stone. Public info only. |
| `/gm` | Game master | Sees answers and live vote counts, opens buzzers, judges, awards stones, fixes scores. |
| `/` | Phones | Join with room code + name + character card, buzz, vote. |
| `/api/roster` | Phone hero picker | `{ code, players: [{ id, name, heroId }] }`, CORS open. Hides cards that are already claimed. |

## How a game runs

1. Phones join with the room code, their name and **the character card they were dealt** (cards someone
   else already claimed are hidden; each card can be claimed once). The card's faction puts them straight
   on the **Avengers**, **X-Men** or **Fantastic Four** team; in the lobby, picking a different card moves
   them to its faction, and the GM can still move anyone. "I didn't get a card" players tap a team as
   before. The first person on a team is its leader and picks clues; anyone can buzz. The phone shows
   the hero and its power; the TV lobby and GM console show each player's hero after their name.
   This is the one login of the night: the hero list lives in `shared/heroes.js` (`npm run heroes:check`).
2. GM taps **Start game**. A random team picks first.
3. **Normal clue, first shot:** GM reads it and the **picking team answers first** (they talk it over
   and say it out loud). GM taps Correct (+value, they pick again), Wrong (−half value) or **They pass**
   (no penalty). After a wrong answer or a pass the picking team is locked out and the buzzers open for
   the **other** teams: the first buzz answers out loud, GM taps Correct (+value, that team picks next)
   or Wrong (−half value, team locked out, buzzers reopen). **Skip first shot** opens the buzzers to
   every team, the old way.
   The first time each mechanic comes up (first shot, buzz-in after a miss, a stone, a Daily Double,
   sitting out), the TV and every phone show a card explaining it for 8 seconds (phones can close it early with "Got it"). Buzzers stay shut until it closes, so everyone gets to read it.
   The rules text lives in `shared/rules.js` (also the lobby "How to play" panels).
4. **Infinity Stone tile:** one per category. It looks like any other tile until it's picked. The TV
   shows a "Most likely to…" prompt about the picking team. Everyone *else* votes on their phones for
   one person on that team. GM taps **Close vote and award** (or taps a name to break a tie). The winner
   holds the stone and their team gets the tile's points. Stones carry into Civil War:

   | Stone | Civil War power (once, any time) |
   |---|---|
   | Space (blue) | Re-rack up to two of your opponent's remaining cups, before any shot |
   | Mind (yellow) | Pull one opponent onto your side for three turns; each turn they don't make a cup, they take a shot |
   | Reality (red) | The opposing shooter throws one-armed (other arm behind their back) for three throws |
   | Power (purple) | The opposing team drinks double for one made cup |
   | Time (green) | Republican holder: put back two of your made cups. Democrat holder: whoever drank last on the other side drinks it again |
   | Soul (orange) | A player you love on the other team takes two shots |

5. When the board is cleared (or GM taps **End game now**), the TV shows the standings and every stone holder.
   In the hub, the GM goes back to the hub and launches the next game from there.

## The board

`content/questions.csv`:

```
category,value,question,answer,stone
Road to Doomsday,100,This Oscar winner returns to the MCU to play Doctor Doom...,Who is Robert Downey Jr.?,
Before and After,200,Most likely to mess up installing IKEA furniture...,Room vote,Mind
```

- `stone` is one of `Space, Mind, Reality, Power, Time, Soul`. Stone rows don't need an answer.
- Up to 12 categories × 5 clues (100–500). The shipped board is 6 × 5 with one stone per category.
- **Finish the Carol** is lyric-based, so it needs no audio: the TV shows the opening of a
  public-domain carol and the team finishes the line. Stick to public-domain songs if you write
  more (modern songs' lyrics are copyrighted, and this repo is public).
- **Song clips (optional):** an `audio` column (also accepted: `song`, `clip`) plays a clip on the
  TV when the clue opens: a file in the `music/` folder or an `https://` URL. The GM console gets
  **Play from the top** and **Stop**. See `music/README.md`.
- Edit the file and tap **Reload questions** in the GM lobby, or point `SHEET_CSV_URL` at a Google
  Sheet with the same columns (File → Share → Publish to web → CSV) to edit from your phone.

## Settings (env)

| Var | Default | |
|---|---|---|
| `PORT` | `3002` | |
| `ROOM_CODE` | `DOOM` | |
| `TITLE` | `Merry Doomsday` | Title mark on the TV, GM console and phones (last word in gold), and the server log |
| `TEAMS` | `Avengers:#d0433b,X-Men:#e7b93c,Fantastic Four:#4a9fe8` | Teams that exist from the start. `TEAMS=` (empty) lets players create their own. |
| `QUESTIONS_CSV` | `jeopardy/content/questions.csv` | |
| `SHEET_CSV_URL` | (none) | Google Sheet CSV, tried before the file |
| `DAILY_DOUBLES` | `0` | Classic Daily Doubles, if you want them too (never on a stone tile) |
| `STATE_FILE` | `jeopardy/.data/state.json` | Players (with their hero), teams, scores and stones survive a server restart |

## Inside the party hub

The hub builds the room itself instead of `server/index.js`:

```js
import { Room } from './jeopardy/server/room.js'
import { wire } from './jeopardy/server/sockets.js'
const nsp = io.of('/jeopardy')
const room = new Room(nsp, 'DOOM', opts) // restores the snapshot and seeds the teams
wire(nsp, room)
await room.loadQuestions()
```

`opts` (all optional; anything left out falls back to the env var / default above):

| Option | Replaces | |
|---|---|---|
| `title` | `TITLE` | Title mark on every screen |
| `teams` | `TEAMS` | `[{ name, color, icon }]`. `icon` is an image URL shown instead of the color dot (TV score strip and lobby, GM team rows, phone team picker and header, final standings). A team restored from the snapshot takes the configured color and icon. |
| `sheetUrl` | `SHEET_CSV_URL` | `''` means no sheet (the env var is ignored) |
| `questionsCsv` | `QUESTIONS_CSV` | |
| `stateFile` | `STATE_FILE` | |
| `dailyDoubles` | `DAILY_DOUBLES` | |

What the hub calls:

- `room.seedPlayer({ id, name, heroId })`: adds the player (offline until their phone connects) or updates
  their name and card. A card puts them on its faction team, same rule as the phone login; no card means
  they pick a team on their phone. Doesn't sync; call `room.sync()` after.
- `room.removePlayer(id)`, `room.sync()`, `room.loadQuestions()`.
- `room.summary()` → `{ status: 'not-started' | 'in-progress' | 'finished', headline, standings: [{ name, score }] }`.
  Teams with players only, highest score first. `headline` is `'Avengers win with 1800'` (a tie:
  `'Avengers & X-Men tie with 1800'`) once the game is over, else `null`.
- `flush()` from `server/persist.js` on shutdown writes the pending snapshot.

Phones: the hub saves the `doomsday-player` identity (`{ playerId, name, code, heroId }`) in localStorage
before it shows `<Player />`, so the phone joins without the join screen.

## Files

```
server/index.js      standalone Express + Socket.IO (namespace /jeopardy), serves client/dist
server/sockets.js    hello / action / disconnect handlers: wire(nsp, room), shared with the party hub
server/room.js       players (+ hero card), teams (seeded factions, hero auto-join), stones, actions, state sync,
                     the hub API (seedPlayer, summary)
server/game.js       Jeopardy engine: clue → buzz → judge, and the stone vote stage
server/stones.js     the six stones, colors and Civil War powers
server/questions.js  CSV / Google Sheet loader
server/persist.js    crash-insurance snapshot
client/src/          Host.jsx (TV), GM.jsx, Player.jsx (phones), theme.css
../shared/           hero cards (heroes.js) and the phone HeroPicker, shared with Face-Off and the hub
client/public/photos original holiday illustrations shown on the TV; drop in more images any time
test/smoke.js        hero login checks + full simulated game: npm run jeopardy:smoke
test/hub-api.js      Room options, seedPlayer, removePlayer, summary(): node jeopardy/test/hub-api.js
```

The answer to the active clue is never sent to the TV or phones before the reveal, and vote counts
stay on the GM console until the stone is awarded.
