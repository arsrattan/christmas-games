# Music and song clips

Audio files here are served at `/music/<file>`. Two things use them:

- **Background music** on the TV: list files under `music:` in `party.config.yaml` (or the
  `MUSIC_LOBBY` / `MUSIC_JEOPARDY` / `MUSIC_FACEOFF` env vars). Without any files the TV plays the
  built-in tracks (`carols`, `heroic`), which are synthesized in the browser.
- **Song clips** in Jeopardy (optional; the shipped board doesn't use any): put the file name
  (e.g. `tunes/intro.mp3`) in an `audio` column of `jeopardy/content/questions.csv`. The TV plays it when the clue opens, and
  the GM can replay or stop it.

mp3, m4a, ogg, wav, webm and flac all work. Subfolders are fine.

**This repo is public.** Anything committed here is downloadable by anyone, so don't commit
songs you don't have the rights to share. Instead, either:

- use `https://` links to files hosted somewhere private-ish (they go straight to the browser), or
- set `MUSIC_DIR` to a folder outside the repo (e.g. a Railway volume) and put the files there.

`npm run config:check` reports any background-music file it can't find; the Jeopardy GM console
reports a missing clip.
