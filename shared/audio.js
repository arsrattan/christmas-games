// One WebAudio graph for the whole TV page (the hub and every game it shows), with a few
// synthesized instruments: bells (glockenspiel / music box), sleigh bells, brass, timpani and a
// whoosh. Everything is generated in the browser: no audio files, nothing copyrighted.
// Browsers need one tap before audio can play: the TV's speaker button calls enableAudio().
//
//   master ─┬─ sfx bus   (stings and jingles)
//           └─ duck ── music volume ── music bus (background music; dips under the stings)
import { useEffect, useState } from 'react'

let ctx = null
let master = null
let sfxBus = null
let musicBus = null
let musicVol = null
let duckGain = null
let noise = null
const listeners = new Set()

export const getCtx = () => ctx
let musicLevel = 0.6

/** Background music level, 0–1 (the built-in songs are written quiet, so 1 is still gentle). */
export function setMusicVolume(v) {
  musicLevel = Math.max(0, Math.min(1, Number(v) || 0)) * 2
  if (musicVol) musicVol.gain.setTargetAtTime(musicLevel, ctx.currentTime, 0.2)
}
export function audioReady() { return !!ctx && ctx.state === 'running' }

/** cb(on) whenever sound is switched on or off. Returns an unsubscribe function. */
export function onAudioChange(cb) { listeners.add(cb); return () => listeners.delete(cb) }

export async function enableAudio() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext
    if (!AC) return
    ctx = new AC()
    master = ctx.createGain()
    master.gain.value = 0.8
    // a gentle limiter so a big chord can't clip the TV's speakers
    const comp = ctx.createDynamicsCompressor()
    comp.threshold.value = -10
    comp.ratio.value = 4
    master.connect(comp)
    comp.connect(ctx.destination)
    sfxBus = ctx.createGain()
    sfxBus.connect(master)
    duckGain = ctx.createGain()
    duckGain.connect(master)
    musicVol = ctx.createGain()
    musicVol.gain.value = musicLevel
    musicVol.connect(duckGain)
    musicBus = ctx.createGain()
    musicBus.connect(musicVol)
    noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate)
    const d = noise.getChannelData(0)
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
  }
  await ctx.resume()
  for (const cb of listeners) cb(true)
}

export function disableAudio() {
  if (ctx) ctx.suspend()
  for (const cb of listeners) cb(false)
}

/** One-tap sound toggle for the TV. */
export function useSoundToggle(onEnable) {
  const [on, setOn] = useState(audioReady())
  useEffect(() => onAudioChange(setOn), [])
  const toggle = async () => {
    if (on) disableAudio()
    else { await enableAudio(); onEnable?.() }
  }
  return [on, toggle]
}

// ---------- ducking: the music dips while a sting plays ----------
const duckers = new Set()
/** cb(level, seconds) when the music should dip to `level` (0–1) for `seconds`. */
export function onDuck(cb) { duckers.add(cb); return () => duckers.delete(cb) }
export function duck(seconds, level = 0.3) {
  if (!audioReady()) return
  const t = ctx.currentTime
  const g = duckGain.gain
  g.cancelScheduledValues(t)
  g.setValueAtTime(g.value, t)
  g.linearRampToValueAtTime(level, t + 0.06)
  g.setValueAtTime(level, t + seconds)
  g.linearRampToValueAtTime(1, t + seconds + 0.6)
  for (const cb of duckers) cb(level, seconds)
}

// ---------- instruments ----------
export const NOTE = (() => {
  const names = { C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11 }
  return n => {
    if (typeof n === 'number') return n
    const m = /^([A-G][#b]?)(-?\d)$/.exec(n)
    if (!m) return 0
    return 440 * 2 ** ((names[m[1]] + (Number(m[2]) + 1) * 12 - 69) / 12)
  }
})()

const at = when => ctx.currentTime + (when || 0)
const out = bus => (bus === 'music' ? musicBus : sfxBus)

function env(g, t0, { attack = 0.005, peak, hold = 0, decay }) {
  g.gain.setValueAtTime(0.0001, t0)
  g.gain.exponentialRampToValueAtTime(peak, t0 + attack)
  if (hold) g.gain.setValueAtTime(peak, t0 + attack + hold)
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + attack + hold + decay)
  return t0 + attack + hold + decay
}

/** Glockenspiel / celesta: a few inharmonic sine partials that ring and fade. */
export function bell(note, { when = 0, gain = 0.16, decay = 1.1, bus } = {}) {
  if (!audioReady()) return
  const f = NOTE(note), t0 = at(when)
  ;[[1, 1, 1], [2.76, 0.32, 0.45], [5.4, 0.12, 0.25], [8.93, 0.05, 0.15]].forEach(([ratio, amp, dk]) => {
    if (f * ratio > 16000) return
    const o = ctx.createOscillator(), g = ctx.createGain()
    o.frequency.value = f * ratio
    const end = env(g, t0, { attack: 0.002, peak: gain * amp, decay: decay * dk })
    o.connect(g); g.connect(out(bus))
    o.start(t0); o.stop(end + 0.05)
  })
}

/** Music box: brighter attack, shorter ring. */
export function musicBox(note, { when = 0, gain = 0.1, decay = 0.9, bus = 'music' } = {}) {
  if (!audioReady()) return
  const f = NOTE(note), t0 = at(when)
  ;[[1, 1, 1], [2, 0.18, 0.5], [3, 0.08, 0.3], [4.2, 0.05, 0.15]].forEach(([ratio, amp, dk]) => {
    const o = ctx.createOscillator(), g = ctx.createGain()
    o.frequency.value = f * ratio
    const end = env(g, t0, { attack: 0.003, peak: gain * amp, decay: decay * dk })
    o.connect(g); g.connect(out(bus))
    o.start(t0); o.stop(end + 0.05)
  })
}

/** Sleigh bells: quick shakes of bright noise plus a few tiny jingles. */
export function sleigh({ when = 0, dur = 0.5, shakes = 5, gain = 0.12, bus } = {}) {
  if (!audioReady()) return
  const t0 = at(when)
  const src = ctx.createBufferSource()
  src.buffer = noise
  const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 6500
  const bp = ctx.createBiquadFilter(); bp.type = 'peaking'; bp.frequency.value = 9500; bp.gain.value = 8
  const g = ctx.createGain()
  g.gain.setValueAtTime(0.0001, t0)
  for (let i = 0; i < shakes; i++) {
    const s = t0 + (i * dur) / shakes
    const peak = gain * (i === 0 ? 1 : 0.55 + Math.random() * 0.35)
    g.gain.setValueAtTime(0.0001, s)
    g.gain.exponentialRampToValueAtTime(peak, s + 0.008)
    g.gain.exponentialRampToValueAtTime(0.0001, s + Math.min(0.09, dur / shakes))
  }
  src.connect(hp); hp.connect(bp); bp.connect(g); g.connect(out(bus))
  src.start(t0, Math.random()); src.stop(t0 + dur + 0.15)
  for (let i = 0; i < Math.min(6, shakes + 1); i++) {
    const o = ctx.createOscillator(), og = ctx.createGain()
    o.frequency.value = 5200 + Math.random() * 3200
    const s = t0 + Math.random() * dur
    env(og, s, { attack: 0.002, peak: gain * 0.25, decay: 0.12 })
    o.connect(og); og.connect(out(bus))
    o.start(s); o.stop(s + 0.2)
  }
}

/** Brass section: detuned saws through a filter that opens on the attack. */
export function brass(notes, { when = 0, dur = 0.4, gain = 0.09, bright = 2600, bus } = {}) {
  if (!audioReady()) return
  const t0 = at(when)
  for (const n of [].concat(notes)) {
    const f = NOTE(n)
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 1.2
    lp.frequency.setValueAtTime(f * 1.5, t0)
    lp.frequency.exponentialRampToValueAtTime(Math.max(f * 2, bright), t0 + 0.05)
    lp.frequency.exponentialRampToValueAtTime(Math.max(f * 1.6, bright * 0.45), t0 + dur)
    const g = ctx.createGain()
    const end = env(g, t0, { attack: 0.035, peak: gain, hold: Math.max(0, dur - 0.15), decay: 0.16 })
    for (const cents of [-7, 6]) {
      const o = ctx.createOscillator()
      o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = cents
      o.connect(lp); o.start(t0); o.stop(end + 0.05)
    }
    lp.connect(g); g.connect(out(bus))
  }
}

/** Timpani: a pitched thump that drops slightly as it rings. */
export function timpani(note = 'G2', { when = 0, gain = 0.32, decay = 0.9, bus } = {}) {
  if (!audioReady()) return
  const f = NOTE(note), t0 = at(when)
  const o = ctx.createOscillator(), g = ctx.createGain()
  o.frequency.setValueAtTime(f * 1.35, t0)
  o.frequency.exponentialRampToValueAtTime(f, t0 + 0.08)
  const end = env(g, t0, { attack: 0.004, peak: gain, decay })
  o.connect(g); g.connect(out(bus))
  o.start(t0); o.stop(end + 0.05)
  const src = ctx.createBufferSource(); src.buffer = noise
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900
  const ng = ctx.createGain()
  env(ng, t0, { attack: 0.002, peak: gain * 0.5, decay: 0.08 })
  src.connect(lp); lp.connect(ng); ng.connect(out(bus))
  src.start(t0, Math.random()); src.stop(t0 + 0.2)
}

/** Cymbal swell or crash. */
export function cymbal({ when = 0, gain = 0.07, decay = 1.4, swell = 0, bus } = {}) {
  if (!audioReady()) return
  const t0 = at(when)
  const src = ctx.createBufferSource(); src.buffer = noise; src.loop = true
  const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 4500
  const g = ctx.createGain()
  g.gain.setValueAtTime(0.0001, t0)
  g.gain.exponentialRampToValueAtTime(gain, t0 + (swell || 0.005))
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + (swell || 0.005) + decay)
  src.connect(hp); hp.connect(g); g.connect(out(bus))
  src.start(t0); src.stop(t0 + (swell || 0.005) + decay + 0.1)
}

/** Air moving: filtered noise sweeping up or down (a card flying, a dramatic entrance). */
export function whoosh({ when = 0, dur = 0.3, from = 500, to = 3500, gain = 0.1, bus } = {}) {
  if (!audioReady()) return
  const t0 = at(when)
  const src = ctx.createBufferSource(); src.buffer = noise
  const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 1.4
  bp.frequency.setValueAtTime(from, t0)
  bp.frequency.exponentialRampToValueAtTime(to, t0 + dur)
  const g = ctx.createGain()
  g.gain.setValueAtTime(0.0001, t0)
  g.gain.exponentialRampToValueAtTime(gain, t0 + dur * 0.6)
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur)
  src.connect(bp); bp.connect(g); g.connect(out(bus))
  src.start(t0, Math.random()); src.stop(t0 + dur + 0.05)
}

/** A soft tone for basses and pads (music). */
export function soft(note, { when = 0, dur = 0.5, gain = 0.08, type = 'triangle', attack = 0.02, bus = 'music', cutoff } = {}) {
  if (!audioReady()) return
  const f = NOTE(note), t0 = at(when)
  const o = ctx.createOscillator(), g = ctx.createGain()
  o.type = type; o.frequency.value = f
  let node = o
  if (cutoff) { const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = cutoff; o.connect(lp); node = lp }
  const end = env(g, t0, { attack, peak: gain, hold: Math.max(0, dur - attack - 0.12), decay: 0.12 })
  node.connect(g); g.connect(out(bus))
  o.start(t0); o.stop(end + 0.05)
}
