# Avengers: Merry Doomsday

Games and printables for the 2026 Christmas parties. Doom has declared war on the holidays.

| Folder | What's in it |
|---|---|
| [`jeopardy/`](jeopardy/) | **MCU Jeopardy**: team Jeopardy on the TV, phones as buzzers, six hidden Infinity Stone tiles decided by a room vote |
| [`assets/print/`](assets/print/) | Character cards, Assassin contracts and the rules poster, ready for 4x6 photo prints |

Coming later: the Anomia app.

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

Before every party: `npm run jeopardy:smoke` plays a whole game with simulated phones and should print `PASS`.

## Deploy (Railway)

New service from this repo. Build: `npm install && npm run build`. Start: `npm start`. Railway sets `PORT`.
Optional env: `ROOM_CODE`, `TITLE`, `TEAMS`, `SHEET_CSV_URL` (see [`jeopardy/README.md`](jeopardy/README.md)).
Websockets are required, so serverless hosts (Vercel, Netlify) won't work.

## Santa Cup scoring

Points are per player. In team games every member of the winning team scores. Highest total takes the Santa Cup, awarded after karaoke.

| Event | Points |
|---|---|
| MCU Jeopardy (factions) | 1st place team +10 each, 2nd +5, 3rd +2 |
| Avengers: Civil War (sides) | Winning side +10 each, losing side +2 |
| Anomia | Winner +5 |
| Ornament Judging (room vote, no self-votes) | Winner +5 |
| Assassin | +2 per kill, +5 if still alive at Ornament Judging |
| Karaoke: Life of the Party award (room vote) | Best singer +10 |
| White Elephant | No points; the gift is the prize |

Ties: most Assassin kills, then the Anomia winner.

## Party order

1. Assemble: character cards dealt at the door, Assassin envelopes drawn once everyone's in
2. The Feast
3. MCU Jeopardy (this app): Infinity Stones won here are used in Civil War
4. Avengers: Civil War
5. White Elephant with Superpowers (powers are on the character cards)
6. Anomia
7. Ornament Judging (Assassin ends here)
8. Karaoke: Guardians of the Galaxy Edition, then the Life of the Party vote and the Santa Cup
