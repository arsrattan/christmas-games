# Avengers: Merry Doomsday

Games and printables for the 2026 Christmas parties. Doom has declared war on the holidays.

| Folder | What's in it |
|---|---|
| [`party/`](party/) | **The party hub**: one URL, one room code. Guests sign in once with their name and character card; the GM launches each game and every TV and phone follows |
| [`party.config.yaml`](party.config.yaml) | **Your settings**: room code, party title, game names, team colors and team icons |
| [`.env.example`](.env.example) | The same settings as env vars (for Railway's Variables page, or a local `.env`) |
| [`jeopardy/`](jeopardy/) | **MCU Jeopardy**: team Jeopardy on the TV, phones as buzzers, six hidden Infinity Stone tiles decided by a room vote |
| [`faceoff/`](faceoff/) | **Multiverse Face-Off**: flip category cards from your phone; matching gems face off and race to name an example of each other's category. Cascades, wilds, the GM judges |
| [`shared/`](shared/) | The character cards as data (`heroes.js`) and the phone card picker |
| [`assets/print/`](assets/print/) | Character cards, Assassin contracts and the rules poster, ready for 4x6 photo prints |
| [`assets/icons/`](assets/icons/) | Placeholder team icons (original art); swap in your own |

## Run the party in 60 seconds

```bash
npm install
npm run build
npm start                     # http://localhost:3000
```

Open three things on the same wifi:

- **TV:** `http://<laptop-ip>:3000/host`. Tap 🔇 once to turn on sound and background music (browsers need one tap).
- **Game master (you):** `http://<laptop-ip>:3000/gm`, on your phone or laptop
- **Guests:** `http://<laptop-ip>:3000`, room code **DOOM**

Find `<laptop-ip>` with `ipconfig getifaddr en0` (Mac). To avoid wifi trouble entirely, deploy it (below) and everyone uses the public URL.

### How the night flows

1. **Sign in (once).** As guests arrive, they open the URL on their phone, type the room code, their
   name, and pick the character card they were dealt. Cards someone already claimed disappear from
   the list. The card puts them on their faction team. The TV lobby shows everyone by team.
2. **Launch a game.** On `/gm`, tap **▶ MCU Jeopardy**. The TV shows "Up next" and then the game; every
   phone drops straight into it, already signed in and on their team. Run the game from the same
   GM page (its usual controls appear under the party bar).
3. **Back to the lobby.** When it's over, tap **← Party lobby**. The lobby lists the result
   ("Avengers win with 2400"). Later, tap **▶ Multiverse Face-Off** the same way.

Late arrivals sign in any time, even mid-game, and land in whatever's running. The GM lobby can fix a
guest's card or remove them. Phones remember their sign-in, and the server saves everything to
`party/.data/`, so a restart or a dead phone doesn't lose anyone.

## Your settings: `party.config.yaml` or env vars

Two ways to set the same things; use either or both. Env vars win over the file, setting by setting.

Edit [`party.config.yaml`](party.config.yaml), then restart (`npm start`, or redeploy):

```yaml
title: "Avengers: Merry Doomsday"   # big on the TV lobby
roomCode: DOOM                       # 2–8 letters or numbers
games:
  jeopardy: { title: "MCU Jeopardy" }
  faceoff:  { title: "Multiverse Face-Off", wilds: 6 }
teams:
  - name: Avengers
    color: "#d0433b"
    icon: assets/icons/avengers.svg  # a file in this repo, or an https:// URL
```

- **Icons:** put an image (svg, png, jpg, gif, webp) anywhere in the repo, say `assets/icons/`, and
  point `icon:` at it. Square images look best. A full `https://` URL works too.
- **Team names** should match the factions on the character cards (Avengers, X-Men, Fantastic Four)
  so guests are placed automatically.
- Each game can also take a `sheetCsvUrl` (a Google Sheet published as CSV) and `enabled: false`.
- **Music:** `music:` sets the TV's background music for the lobby and each game: the built-in
  `carols` or `heroic`, `off`, or your own files in [`music/`](music/README.md) / `https://` URLs.
  The GM bar has **♪ On/Off** and a volume control for the night. Sound effects are synthesized
  (sleigh bells, glockenspiel, brass, timpani); no audio files needed.
- `npm run config:check` prints what the server will use and flags typos (a missing icon file,
  a bad color, an odd room code) without starting anything. A broken file stops the server with the
  line number; anything else falls back to the default and shows a warning on the GM page.

### Env vars

Every setting has an env var, listed in [`.env.example`](.env.example). Set one and it overrides
that setting in the file; leave it unset or empty and the file's value stands.

| Env var | Setting |
|---|---|
| `PARTY_TITLE` | Party name on the TV |
| `ROOM_CODE` | Room code (2–8 letters or numbers) |
| `JEOPARDY_TITLE`, `FACEOFF_TITLE` | Game names |
| `JEOPARDY_ENABLED`, `FACEOFF_ENABLED` | `true` / `false` |
| `JEOPARDY_SHEET_CSV_URL`, `FACEOFF_SHEET_CSV_URL` | Google Sheet published as CSV |
| `FACEOFF_WILDS` | Wild cards in the Face-Off deck (0–12) |
| `FACEOFF_CARDS_PER_GAME` | Categories dealt into each Face-Off game from the full list (default 100; `all` for every card) |
| `MUSIC_VOLUME` | Background music volume, 0–100 |
| `MUSIC_LOBBY`, `MUSIC_JEOPARDY`, `MUSIC_FACEOFF` | `carols`, `heroic`, `off`, or comma-separated files in `music/` / `https://` URLs |
| `MUSIC_DIR` | Where music files and Jeopardy song clips live (default `music/`) |
| `TEAM_1_NAME`, `TEAM_1_COLOR`, `TEAM_1_ICON` | Team 1 (file order: 1 Avengers, 2 X-Men, 3 Fantastic Four). Same for `TEAM_2_…`, `TEAM_3_…`; a higher number adds a team |

- **On Railway:** service → **Variables** → **Raw Editor**, paste the lines you want from
  `.env.example`, deploy. For team icons, an `https://` image URL is easiest (or a path to an
  image you've committed to the repo).
- **Locally:** `cp .env.example .env` and edit it. `npm start`, `npm run dev` and
  `npm run config:check` read it; `.env` is git-ignored. Put quotes around `#hex` colors in a `.env`
  file (`TEAM_1_COLOR="#d0433b"`), since a bare `#` starts a comment.
- `npm run config:check` lists which settings came from env vars, and warnings name the env var
  that holds a bad value. The server log prints the same at startup.

## Before the party

`npm run smoke` runs every check: the card list against the printables, a full simulated Jeopardy
game, a full Face-Off deck, both games' hub hooks, and the whole night through the hub (sign-in,
launching both games, a late arrival, a kick, a restart, a broken config). It should end in `PASS`.

To start the night fresh, stop the server and delete `party/.data/`.

Each game still runs on its own too (`npm run jeopardy:start`, `npm run faceoff:start`); see
[`jeopardy/README.md`](jeopardy/README.md) and [`faceoff/README.md`](faceoff/README.md).

## Deploy (Railway)

One service from this repo. Build: `npm install && npm run build`. Start: `npm start`. Railway sets
`PORT`. Websockets are required, so serverless hosts (Vercel, Netlify) won't work.

Settings: either commit edits to `party.config.yaml` (Railway redeploys), or set env vars on the
service's Variables page (see [Env vars](#env-vars); changing one redeploys). A good split: leave the
file as the defaults and put tonight's room code, names and icon URLs in Railway's variables. A
redeploy clears `party/.data/`, but phones sign themselves back in (same name and card) when they
reconnect, unless someone else took that name or card meanwhile. To keep the save across redeploys,
attach a Railway volume and set `PARTY_DATA_DIR` to its mount path.

## Santa Cup scoring

Points are per player. In team games every member of the winning team scores. Highest total takes the Santa Cup, awarded after karaoke.

| Event | Points |
|---|---|
| MCU Jeopardy (factions) | 1st place team +10 each, 2nd +5, 3rd +2 |
| Avengers: Civil War (sides) | Winning side +10 each, losing side +2 |
| Multiverse Face-Off | Winner +5 |
| Ornament Judging (room vote, no self-votes) | Winner +5 |
| Assassin | +2 per kill, +5 if still alive at Ornament Judging |
| Karaoke: Life of the Party award (room vote) | Best singer +10 |
| White Elephant | No points; the gift is the prize |

Ties: most Assassin kills, then the Multiverse Face-Off winner.

## Party order

1. Assemble: character cards dealt at the door, Assassin envelopes drawn once everyone's in
2. The Feast
3. MCU Jeopardy (party app; guests sign in once at arrival with their name and character card): Infinity Stones won here are used in Civil War
4. Avengers: Civil War
5. White Elephant with Superpowers (powers are on the character cards)
6. Multiverse Face-Off (party app; same sign-in)
7. Ornament Judging (Assassin ends here)
8. Karaoke: Guardians of the Galaxy Edition, then the Life of the Party vote and the Santa Cup
