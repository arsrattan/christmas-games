You're building **Multiverse Face-Off**, a phone-controlled, Anomia-style party card game, inside the existing repo **github.com/arsrattan/christmas-games**. It's played tonight at a Christmas party (doors 7 PM US Eastern). It needs to be merged, smoke-tested and deployable by **3:00 PM ET today**. Clone the repo, read `README.md` and `jeopardy/README.md` first, then build.

## Context

The party is themed "Avengers: Merry Doomsday" (Doctor Doom has declared war on the holidays). The repo already has a working, deployed-style team Jeopardy game in `jeopardy/`: one Node process (Express + Socket.IO) serving a React/Vite client with three views by URL: `/host` (TV), `/gm` (game master console), `/` (phones). It has room codes, reconnect via a playerId in localStorage, a debounced state snapshot (`persist.js`), a toast/ack action protocol, a synthesized-SFX `sound.js`, a theme (`client/src/theme.css`: armor green, brass, holly red, Anton / Manrope / Space Mono via Fontsource, string lights, falling snow), and a full-game smoke test (`jeopardy/test/smoke.js`). **Copy that architecture and theme.** Reuse its code by copying files into the new folder and adapting them. Don't refactor or change `jeopardy/` (it has to keep working tonight; run `npm run jeopardy:smoke` before you finish).

Players: about 11–15 adults, each on their own phone, one TV, plus the host (Anmol) acting as game master from his phone while also playing.

## Legal and content constraints (hard rules)

- Anomia is a trademarked, published game. **Don't use the name "Anomia," its card text, its category list or its symbols anywhere** (UI, code comments, README, content). Game mechanics aren't protected, so the gameplay loop below is fine. Every category card must be written fresh by you.
- Don't draw or include images of Marvel characters, logos or film/comic stone designs. Symbols and art must be original geometric shapes. No song lyrics in any content.

## The game (implement exactly this)

- **Deck:** a shared draw pile of category cards. Each card has a **category** (e.g. "A Christmas movie", "A Marvel villain", "Something you'd find at Costco") and one of **8 symbols**. Plus **6 wild cards**, each showing two different symbols.
- **Symbols:** 8 original gem shapes, each with a distinct color and shape so they're readable on a TV from across a room and by color-blind players: square cut, marquise, teardrop, round, hexagon, oval, triangle (trillion), star. Render them as inline SVG.
- **Turns:** players sit in join order. On your turn, tap **Flip** on your phone. The top card of the deck goes face up on *your* pile; only each player's top card is "showing".
- **Face-off:** whenever two showing cards have the same symbol (or the two symbols on the active wild card), those two players face off. Each must shout an example of **the other player's category**. First valid answer wins.
- **Resolving:** the winner takes the loser's top card into their **won pile** (1 point each). The loser's next card is now showing, which can trigger a new face-off with anyone: a **cascade**. Resolve cascades automatically, one face-off at a time, before the next turn. If several matches exist at once, resolve them in turn order starting from the player who just flipped.
- **Wild cards:** when a wild is flipped, it goes to the center (replacing any previous wild), and the same player flips again. While a wild is active, its two symbols count as matching each other.
- **End:** the game ends when the deck is empty and no face-off is pending. Most won cards wins. Show final standings and a banner: "Santa Cup: +5 to the winner" (the points are tracked elsewhere; just display it).
- **Judging:** the app can't hear who answered first. The **GM taps the winner** on the console (authoritative, one tap per face-off). As a shortcut, both players in a face-off also see **"They got me"** on their phones, and tapping it concedes. The GM can also **undo the last face-off result** and **skip** a face-off (no card moves; reshuffle the two showing cards to the bottom of their piles is NOT needed; just mark it resolved and move on).
- GM extras: start game, pause/resume, end game early, kick player, reset to lobby, reload cards (lobby only), adjust a player's won count by ±1.

## Views

- **TV (`/host`):** lobby with join URL + room code + player list; in game, a ring/grid of every player's showing card (name, category, symbol, won count) that fits **up to 15 players** on a 16:9 screen without scrolling; whose turn it is; the active wild card in the center. On a face-off: a big **FACE-OFF** splash with the two names and, crucially, **each player's category shown under their opponent** ("Dom must name: A Christmas movie") so the room can judge. Cascades should feel dramatic (sound + motion), but respect `prefers-reduced-motion`.
- **Phone (`/`):** join (room code + name), then: your showing card big, your won count, a big **Flip** button only on your turn, and during your face-off the category you need to answer plus "They got me". Keep the screen awake (copy `wakeLock.js`).
- **GM (`/gm`):** current state, whose turn, the face-off with two big winner buttons, undo, skip, and the extras above. Must be usable one-handed on a phone.

Never leak anything unfair into the public state; there's little secret here, but cards in the draw pile must not be sent to clients.

## Content

`faceoff/content/cards.csv` with header `category,symbol` (symbol optional; when blank, assign symbols round-robin so each symbol appears about equally). Write **96 original categories**, mostly ones a group of 30-somethings can answer in two seconds: Christmas, Marvel/MCU, late-'90s/2000s nostalgia, food and drinks, TV/streaming, sports, brands, everyday life, plus a few spicy-but-not-explicit party ones. Keep them short (2–5 words) and concrete. Include a GOOGLE SHEET option like Jeopardy's `SHEET_CSV_URL` so Anmol can add group in-jokes from his phone.

## Engineering

- New folder `faceoff/` mirroring `jeopardy/` (server/, client/, content/, test/). Default `PORT=3003`, `ROOM_CODE=FACE`, `STATE_FILE=faceoff/.data/state.json` (players and won counts survive a restart; an in-progress deck may be restored too if easy, otherwise the GM restarts).
- Root `package.json` scripts: `faceoff:dev`, `faceoff:build`, `faceoff:start`, `faceoff:smoke`, matching the jeopardy ones. Don't change the existing `build`/`start` scripts (they deploy Jeopardy); document running Face-Off as a **second Railway service** from the same repo with build `npm install && npm run faceoff:build` and start `npm run faceoff:start`.
- Add `.gitignore` entries for `faceoff/client/dist/` and `faceoff/.data/`.
- **Smoke test** (`faceoff/test/smoke.js`, same style as Jeopardy's): start the server on a spare port with a temp state file, join 6 simulated phones and a GM, play the whole deck to the end resolving every face-off (alternate GM taps and "They got me" concessions), assert that cascades and wilds happened at least once (seed the shuffle via `SEED` env for determinism), that card totals are conserved (won + showing + piles + deck + wilds = deck size), and that the draw pile never appears in any client payload.
- Screenshot the TV at 1920×1080 with 12 and 15 players, and a phone at 390×844, during a face-off; fix any overflow before finishing.
- Write `faceoff/README.md` (how to run, views, rules, content format, env vars) and add Face-Off to the table in the root `README.md`.

## Workflow

Work on a branch `feat/multiverse-faceoff`, commit in sensible steps, push, and open a PR to `main` with a summary, how it was tested, and screenshots. Both `npm run jeopardy:smoke` and `npm run faceoff:smoke` must pass. End commit messages with:

```
Co-Authored-By: Claude <noreply@anthropic.com>
```

If something in this brief is ambiguous, make the call that keeps the game fast and fun at a loud party, note it in the PR description, and keep going; Anmol is busy prepping the party and shouldn't be blocked on questions. When you're done, reply with the PR link, the deploy steps, and anything Anmol needs to do himself.
