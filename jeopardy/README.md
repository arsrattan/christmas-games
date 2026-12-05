# MCU Jeopardy: Merry Doomsday

Team Jeopardy for a living room. The TV shows the board, the game master (GM) runs it from a phone,
and everyone buzzes in from their own phone. Ported from the F-Town Friendsgiving module and
reskinned: Infinity Stones replace Daily Doubles.

## Views

| URL | Who | What |
|---|---|---|
| `/host` | TV | Board, clues, stone votes, scores, who holds each stone. Public info only. |
| `/gm` | Game master | Sees answers and live vote counts, opens buzzers, judges, awards stones, fixes scores. |
| `/` | Phones | Join with room code + name + character card, buzz, vote. |
| `/api/roster` | Other apps | `{ code, players: [{ id, name, heroId }] }`, CORS open. Multiverse Face-Off imports tonight's logins from here. |

## How a game runs

1. Phones join with the room code, their name and **the character card they were dealt** (cards someone
   else already claimed are hidden; each card can be claimed once). The card's faction puts them straight
   on the **Avengers**, **X-Men** or **Fantastic Four** team; in the lobby, picking a different card moves
   them to its faction, and the GM can still move anyone. "I didn't get a card" players tap a team as
   before. The first person on a team is its leader and picks clues; anyone can buzz. The phone shows
   the hero and its power; the TV lobby and GM console show each player's hero after their name.
   This is the one login of the night: the hero list lives in `shared/heroes.js` (`npm run heroes:check`).
2. GM taps **Start game**. A random team picks first.
3. **Normal clue:** GM reads it, taps **Open buzzers**, the first buzz answers out loud, GM taps
   Correct (+value, that team picks next) or Wrong (−half value, team locked out, buzzers reopen).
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
   If `FACEOFF_URL` is set, every phone also gets a **Next game: Multiverse Face-Off →** button that
   carries the same login over (`?code=…&pid=…&name=…&hero=…`).

## The board

`content/questions.csv`:

```
category,value,question,answer,stone
Road to Doomsday,100,This Oscar winner returns to the MCU to play Doctor Doom...,Who is Robert Downey Jr.?,
Before and After,200,Most likely to mess up installing IKEA furniture...,Room vote,Mind
```

- `stone` is one of `Space, Mind, Reality, Power, Time, Soul`. Stone rows don't need an answer.
- Up to 12 categories × 5 clues (100–500). The shipped board is 6 × 5 with one stone per category.
- **Name That Tune:** the clue just says "Name that tune"; the answer (song and artist) is on the GM
  console, and the GM plays the intro from their own phone or speaker.
- Edit the file and tap **Reload questions** in the GM lobby, or point `SHEET_CSV_URL` at a Google
  Sheet with the same columns (File → Share → Publish to web → CSV) to edit from your phone.

## Settings (env)

| Var | Default | |
|---|---|---|
| `PORT` | `3002` | |
| `ROOM_CODE` | `DOOM` | |
| `TITLE` | `Merry Doomsday` | Shown on the server log; the TV title mark is fixed |
| `TEAMS` | `Avengers:#d0433b,X-Men:#e7b93c,Fantastic Four:#4a9fe8` | Teams that exist from the start. `TEAMS=` (empty) lets players create their own. |
| `QUESTIONS_CSV` | `jeopardy/content/questions.csv` | |
| `SHEET_CSV_URL` | (none) | Google Sheet CSV, tried before the file |
| `DAILY_DOUBLES` | `0` | Classic Daily Doubles, if you want them too (never on a stone tile) |
| `STATE_FILE` | `jeopardy/.data/state.json` | Players (with their hero), teams, scores and stones survive a server restart |
| `FACEOFF_URL` | (none) | Base URL of Multiverse Face-Off (trailing slash optional). Turns on the phones' hand-off button |
| `FACEOFF_CODE` | `FACE` | Face-Off room code passed in the hand-off link |

## Files

```
server/index.js      Express + Socket.IO, serves client/dist
server/room.js       players (+ hero card), teams (seeded factions, hero auto-join), stones, actions, state sync
server/game.js       Jeopardy engine: clue → buzz → judge, and the stone vote stage
server/stones.js     the six stones, colors and Civil War powers
server/questions.js  CSV / Google Sheet loader
server/persist.js    crash-insurance snapshot
client/src/          Host.jsx (TV), GM.jsx, Player.jsx (phones), theme.css
../shared/           hero cards (heroes.js) and the phone HeroPicker, shared with Face-Off
client/public/photos original holiday illustrations shown on the TV; drop in more images any time
test/smoke.js        hero login checks + full simulated game: npm run jeopardy:smoke
```

The answer to the active clue is never sent to the TV or phones before the reveal, and vote counts
stay on the GM console until the stone is awarded.
