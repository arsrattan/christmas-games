# Avengers: Merry Doomsday

Games and printables for the 2026 Christmas parties. Doom has declared war on the holidays.

| Folder | What's in it |
|---|---|
| [`jeopardy/`](jeopardy/) | **MCU Jeopardy**: team Jeopardy on the TV, phones as buzzers, six hidden Infinity Stone tiles decided by a room vote |
| [`faceoff/`](faceoff/) | **Multiverse Face-Off**: flip category cards from your phone; matching gems face off and race to name an example of each other's category. Cascades, wilds, the GM judges |
| [`shared/`](shared/) | The character cards as data (`heroes.js`) and the phone hero picker, used by both apps |
| [`assets/print/`](assets/print/) | Character cards, Assassin contracts and the rules poster, ready for 4x6 photo prints |

**One login all night.** At the start of the night everyone joins Jeopardy, types their name and
picks the character card they were dealt (taken cards disappear from the list). That sets their
faction team automatically. In Face-Off they just tap their name. Change a card's text in
`assets/print/build_prints.py` and `shared/heroes.js` together; `npm run heroes:check` fails if
they drift apart.

## Run Jeopardy in 60 seconds

```bash
npm install
npm run jeopardy:build
npm run jeopardy:start          # http://localhost:3002
```

Open three things on the same wifi:

- **TV:** `http://<laptop-ip>:3002/host`, tap 🔇 once to turn the sound on
- **Game master (you):** `http://<laptop-ip>:3002/gm`, on your phone or laptop; it shows every answer
- **Players:** `http://<laptop-ip>:3002`, room code **DOOM**

Find `<laptop-ip>` with `ipconfig getifaddr en0` (Mac). To avoid wifi trouble entirely, deploy it (below) and everyone uses the public URL.

Before every party: `npm run jeopardy:smoke` and `npm run faceoff:smoke` play whole games with simulated phones and should print `PASS`.

## Run Face-Off

```bash
npm run faceoff:build
npm run faceoff:start           # http://localhost:3003  (/host, /gm, /), room code FACE
npm run faceoff:smoke           # should print PASS
```

Rules, GM controls and card format: [`faceoff/README.md`](faceoff/README.md).

## Deploy (Railway)

Two services from this one repo. Railway sets `PORT`. Websockets are required, so serverless
hosts (Vercel, Netlify) won't work.

| Service | Build | Start | Env |
|---|---|---|---|
| Jeopardy | `npm install && npm run build` | `npm start` | `FACEOFF_URL=https://<face-off service URL>` (adds the "Next game" button); optional `ROOM_CODE`, `TITLE`, `TEAMS`, `SHEET_CSV_URL` (see [`jeopardy/README.md`](jeopardy/README.md)) |
| Face-Off | `npm install && npm run faceoff:build` | `npm run faceoff:start` | `ROSTER_URL=https://<jeopardy service URL>` (tonight's logins); optional `ROOM_CODE`, `SHEET_CSV_URL`, `WILDS` (see [`faceoff/README.md`](faceoff/README.md)) |

To add Face-Off: in the Railway project, **New → GitHub Repo → this repo**, set the build and start
commands above, generate a domain, then set the two URL variables on each service so each points at the other.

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
3. MCU Jeopardy (app; everyone logs in here with their name and character card): Infinity Stones won here are used in Civil War
4. Avengers: Civil War
5. White Elephant with Superpowers (powers are on the character cards)
6. Multiverse Face-Off (app; same login as Jeopardy)
7. Ornament Judging (Assassin ends here)
8. Karaoke: Guardians of the Galaxy Edition, then the Life of the Party vote and the Santa Cup
