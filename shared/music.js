// Background music for the TV. Each screen (the hub lobby and each game) has a playlist from
// the party config (`music:` in party.config.yaml or MUSIC_* env vars). A track is one of:
//   { kind: 'builtin', id: 'carols' }  public-domain carols on a music box, with sleigh bells
//   { kind: 'builtin', id: 'heroic' }  an original brass-and-timpani march loop
//   { kind: 'file', src }              an mp3/ogg/… URL (played with an <audio> element)
// The music dips under sound effects (shared/audio.js duck()) and stops while a Name That Tune
// clip plays (playClip / stopClip).
import { useEffect } from 'react'
import { getCtx, audioReady, onAudioChange, onDuck, setMusicVolume, musicBox, soft, sleigh, brass, timpani, NOTE } from './audio.js'

// ---------- built-in songs ----------
// [note, beats] pairs; null = rest. Bars give the bass its chord roots (one per bar).
const CAROLS = [
  { // Jingle Bells (chorus), James Lord Pierpont, 1857
    bpm: 132, beatsPerBar: 4,
    bass: ['C3', 'C3', 'C3', 'C3', 'F2', 'C3', 'D3', 'G2', 'C3', 'C3', 'C3', 'C3', 'F2', 'C3', 'G2', 'C3'],
    melody: [
      ['E4', 1], ['E4', 1], ['E4', 2], ['E4', 1], ['E4', 1], ['E4', 2], ['E4', 1], ['G4', 1], ['C4', 1.5], ['D4', 0.5], ['E4', 4],
      ['F4', 1], ['F4', 1], ['F4', 1.5], ['F4', 0.5], ['F4', 1], ['E4', 1], ['E4', 1], ['E4', 0.5], ['E4', 0.5], ['E4', 1], ['D4', 1], ['D4', 1], ['E4', 1], ['D4', 2], ['G4', 2],
      ['E4', 1], ['E4', 1], ['E4', 2], ['E4', 1], ['E4', 1], ['E4', 2], ['E4', 1], ['G4', 1], ['C4', 1.5], ['D4', 0.5], ['E4', 4],
      ['F4', 1], ['F4', 1], ['F4', 1.5], ['F4', 0.5], ['F4', 1], ['E4', 1], ['E4', 1], ['E4', 0.5], ['E4', 0.5], ['G4', 1], ['G4', 1], ['F4', 1], ['D4', 1], ['C4', 4],
    ],
  },
  { // Deck the Halls, traditional Welsh
    bpm: 120, beatsPerBar: 4,
    bass: ['C3', 'C3', 'G2', 'C3', 'C3', 'C3', 'G2', 'C3', 'G2', 'C3', 'D3', 'G2', 'C3', 'C3', 'F2', 'C3'],
    melody: [
      ['G4', 1.5], ['F4', 0.5], ['E4', 1], ['D4', 1], ['C4', 1], ['D4', 1], ['E4', 1], ['C4', 1],
      ['D4', 0.5], ['E4', 0.5], ['F4', 0.5], ['D4', 0.5], ['E4', 1.5], ['D4', 0.5], ['C4', 1], ['B3', 1], ['C4', 2],
      ['G4', 1.5], ['F4', 0.5], ['E4', 1], ['D4', 1], ['C4', 1], ['D4', 1], ['E4', 1], ['C4', 1],
      ['D4', 0.5], ['E4', 0.5], ['F4', 0.5], ['D4', 0.5], ['E4', 1.5], ['D4', 0.5], ['C4', 1], ['B3', 1], ['C4', 2],
      ['D4', 1.5], ['E4', 0.5], ['F4', 1], ['D4', 1], ['E4', 1.5], ['F4', 0.5], ['G4', 1], ['D4', 1],
      ['E4', 0.5], ['F#4', 0.5], ['G4', 1], ['A4', 0.5], ['B4', 0.5], ['C5', 1], ['B4', 1], ['A4', 1], ['G4', 2],
      ['G4', 1.5], ['F4', 0.5], ['E4', 1], ['D4', 1], ['C4', 1], ['D4', 1], ['E4', 1], ['C4', 1],
      ['A4', 0.5], ['A4', 0.5], ['A4', 0.5], ['A4', 0.5], ['G4', 1.5], ['F4', 0.5], ['E4', 1], ['D4', 1], ['C4', 2],
    ],
  },
  { // We Wish You a Merry Christmas, traditional English
    bpm: 150, beatsPerBar: 3, pickup: 1,
    bass: ['C3', 'F2', 'D3', 'G2', 'E3', 'F2', 'G2', 'C3'],
    melody: [
      ['G4', 1],
      ['C5', 1], ['C5', 0.5], ['D5', 0.5], ['C5', 0.5], ['B4', 0.5], ['A4', 1], ['A4', 1], ['A4', 1],
      ['D5', 1], ['D5', 0.5], ['E5', 0.5], ['D5', 0.5], ['C5', 0.5], ['B4', 1], ['G4', 1], ['G4', 1],
      ['E5', 1], ['E5', 0.5], ['F5', 0.5], ['E5', 0.5], ['D5', 0.5], ['C5', 1], ['A4', 1], ['G4', 0.5], ['G4', 0.5],
      ['A4', 1], ['D5', 1], ['B4', 1], ['C5', 2],
    ],
  },
]

// An original march: horns over a driving string ostinato, timpani on the downbeats.
const HEROIC = {
  bpm: 112, beatsPerBar: 4,
  chords: [['D', 'F', 'A'], ['Bb', 'D', 'F'], ['F', 'A', 'C'], ['C', 'E', 'G'], ['D', 'F', 'A'], ['Bb', 'D', 'F'], ['G', 'Bb', 'D'], ['A', 'C#', 'E']],
  roots: ['D2', 'Bb1', 'F2', 'C2', 'D2', 'Bb1', 'G1', 'A1'],
  melody: [
    ['D4', 1.5], ['A4', 0.5], ['A4', 1], ['G4', 0.5], ['F4', 0.5],
    ['F4', 1.5], ['D4', 0.5], ['Bb3', 2],
    ['C4', 1], ['F4', 1], ['A4', 1.5], ['G4', 0.5],
    ['G4', 3], ['E4', 1],
    ['D4', 1.5], ['A4', 0.5], ['D5', 2],
    ['C5', 1], ['Bb4', 1], ['A4', 1], ['F4', 1],
    ['G4', 1.5], ['Bb4', 0.5], ['D5', 1], ['C5', 1],
    ['C#5', 2], ['E5', 2],
  ],
}

/** Schedules a built-in song on the music bus a little ahead of time. Returns stop(). */
function playBuiltin(id) {
  const ctx = getCtx()
  if (!ctx) return () => {}
  let stopped = false
  let t = ctx.currentTime + 0.15
  let songIndex = Math.floor(Math.random() * CAROLS.length)
  const queue = [] // [time, fn]

  const enqueueCarol = song => {
    const beat = 60 / song.bpm
    let b = 0
    for (const n of song.melody) {
      const [note, len] = n
      if (note) queue.push([t + b * beat, when => musicBox(note, { when, gain: 0.085, decay: Math.min(1.4, len * beat * 1.6) })])
      b += len
    }
    const bars = song.bass.length
    const start = song.pickup ? song.pickup : 0
    for (let i = 0; i < bars; i++) {
      const bt = t + (start + i * song.beatsPerBar) * beat
      const root = song.bass[i]
      queue.push([bt, when => soft(root, { when, dur: beat * 1.6, gain: 0.07 })])
      queue.push([bt + beat * (song.beatsPerBar === 3 ? 1 : 2), when => soft(NOTE(root) * 1.5, { when, dur: beat * 0.9, gain: 0.04 })])
      for (let k = 1; k < song.beatsPerBar; k += song.beatsPerBar === 3 ? 1 : 2) queue.push([bt + k * beat, when => sleigh({ when, dur: beat * 0.5, shakes: 2, gain: 0.025, bus: 'music' })])
    }
    t += (b + song.beatsPerBar) * beat // a bar's rest between songs
  }

  const enqueueHeroic = () => {
    const beat = 60 / HEROIC.bpm
    HEROIC.roots.forEach((root, bar) => {
      const bt = t + bar * HEROIC.beatsPerBar * beat
      queue.push([bt, when => timpani(root, { when, gain: 0.12, bus: 'music' })])
      queue.push([bt + 2 * beat, when => timpani(root, { when, gain: 0.07, bus: 'music' })])
      // ostinato: eighth notes, root and octave
      for (let e = 0; e < 8; e++) {
        const n = NOTE(root) * (e % 4 === 3 ? 4 : 2)
        queue.push([bt + e * beat * 0.5, when => soft(n, { when, dur: beat * 0.32, gain: 0.04, type: 'sawtooth', cutoff: 900 })])
      }
      const chord = HEROIC.chords[bar].map(p => `${p}3`)
      queue.push([bt, when => brass(chord, { when, dur: beat * 3.6, gain: 0.018, bright: 1200, bus: 'music' })])
    })
    let b = 0
    for (const [note, len] of HEROIC.melody) {
      queue.push([t + b * beat, when => brass(note, { when, dur: len * beat * 0.92, gain: 0.035, bright: 1800, bus: 'music' })])
      b += len
    }
    t += HEROIC.roots.length * HEROIC.beatsPerBar * beat
  }

  const tick = () => {
    if (stopped || !audioReady()) return
    const horizon = ctx.currentTime + 0.4
    if (t < ctx.currentTime) t = ctx.currentTime + 0.1 // after a pause, carry on from now
    while (queue.length < 8 && t < horizon + 4) {
      if (id === 'heroic') enqueueHeroic()
      else { enqueueCarol(CAROLS[songIndex % CAROLS.length]); songIndex++ }
    }
    queue.sort((a, b) => a[0] - b[0])
    while (queue.length && queue[0][0] < horizon) {
      const [time, fn] = queue.shift()
      if (time >= ctx.currentTime - 0.05) fn(Math.max(0, time - ctx.currentTime))
    }
  }
  const timer = setInterval(tick, 100)
  tick()
  return () => { stopped = true; clearInterval(timer); queue.length = 0 }
}

// ---------- the player ----------
let current = null // { key, stop }
let clip = null // HTMLAudioElement for a Name That Tune clip
let wanted = null // { key, tracks, volume }

function stopCurrent() {
  if (current) { current.stop(); current = null }
}

function start() {
  if (!wanted || clip || !audioReady()) return stopCurrent()
  if (current?.key === wanted.key) return current.setVolume?.(wanted.volume)
  stopCurrent()
  const tracks = wanted.tracks
  if (!tracks.length) return
  let i = 0
  let el = null
  let stopBuiltin = null
  let duckLevel = 1
  const key = wanted.key
  const vol = () => wanted?.volume ?? 0.3
  const playTrack = () => {
    const tr = tracks[i % tracks.length]
    if (tr.kind === 'builtin') {
      stopBuiltin = playBuiltin(tr.id)
      return
    }
    el = new Audio(tr.src)
    el.volume = vol() * duckLevel
    el.onended = () => { el = null; i++; playTrack() }
    el.onerror = () => { el = null; i++; if (tracks.length > 1) setTimeout(playTrack, 500) }
    el.play().catch(() => {})
  }
  const offDuck = onDuck((level, seconds) => {
    if (!el) return
    duckLevel = level
    el.volume = vol() * duckLevel
    setTimeout(() => { duckLevel = 1; if (el) el.volume = vol() }, seconds * 1000 + 300)
  })
  setMusicVolume(vol())
  playTrack()
  current = {
    key,
    setVolume: v => { setMusicVolume(v); if (el) el.volume = v * duckLevel },
    stop: () => { offDuck(); stopBuiltin?.(); if (el) { const e = el; el = null; fadeOut(e) } },
  }
}


function fadeOut(el) {
  const v0 = el.volume
  let k = 0
  const t = setInterval(() => {
    k++
    el.volume = Math.max(0, v0 * (1 - k / 10))
    if (k >= 10) { clearInterval(t); el.pause() }
  }, 60)
}

onAudioChange(on => (on ? start() : stopCurrent()))

/** Play a clip (Name That Tune) over everything; the music stops until it ends or stopClip(). */
export function playClip(src) {
  stopClip()
  if (!src) return
  stopCurrent()
  clip = new Audio(src)
  clip.volume = 1
  clip.onended = () => { clip = null; start() }
  clip.onerror = () => { clip = null; start() }
  clip.play().catch(() => { clip = null; start() })
}
export function stopClip() {
  if (!clip) return
  const c = clip
  clip = null
  fadeOut(c)
  start()
}
export const clipPlaying = () => !!clip

/** Play this scene's tracks (no-op if it's already playing); [] or null stops the music. */
export function setScene(scene, tracks, volume = 0.4) {
  const list = tracks || []
  const key = `${scene}|${list.map(t => t.src || t.id).join(',')}`
  wanted = list.length ? { key, tracks: list, volume } : null
  if (current?.key === key) current.setVolume(volume)
  else start()
}
export function stopMusic() { wanted = null; stopCurrent() }

/**
 * TV: keep the right playlist playing. `music` is the hub's { on, volume, scenes }, `scene` is
 * 'lobby' or a game id.
 */
export function useMusic(music, scene) {
  const tracks = (music?.on && music.scenes?.[scene]) || []
  const key = `${scene}|${tracks.map(t => t.src || t.id).join(',')}`
  const volume = music?.volume ?? 0.4
  useEffect(() => { setScene(scene, tracks, volume) }, [key, volume]) // eslint-disable-line
  useEffect(() => () => stopMusic(), [])
}
