// Small synthesized SFX via WebAudio, no audio files (adapted from jeopardy/client/src/sound.js).
// Browsers need one user gesture before audio plays: call enableAudio() from a tap.
import { useState } from 'react'

let ctx = null
let master = null

export function audioReady() { return !!ctx && ctx.state === 'running' }

export async function enableAudio() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext
    if (!AC) return
    ctx = new AC()
    master = ctx.createGain()
    master.gain.value = 0.5
    master.connect(ctx.destination)
  }
  await ctx.resume()
  tone({ freq: 660, dur: 0.12, gain: 0.15, type: 'triangle' })
}

export function disableAudio() { if (ctx) ctx.suspend() }

function tone({ freq, endFreq, type = 'sine', dur = 0.2, gain = 0.25, when = 0 }) {
  if (!audioReady()) return
  const t0 = ctx.currentTime + when
  const osc = ctx.createOscillator()
  const g = ctx.createGain()
  osc.type = type
  osc.frequency.setValueAtTime(freq, t0)
  if (endFreq) osc.frequency.exponentialRampToValueAtTime(endFreq, t0 + dur)
  g.gain.setValueAtTime(0.0001, t0)
  g.gain.exponentialRampToValueAtTime(gain, t0 + 0.01)
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur)
  osc.connect(g); g.connect(master)
  osc.start(t0); osc.stop(t0 + dur + 0.05)
}

function chord(freqs, opts = {}) {
  freqs.forEach((f, i) => tone({ freq: f, ...opts, when: (opts.when || 0) + i * (opts.stagger || 0) }))
}

export const sfx = {
  /** a card was flipped */
  flip() { tone({ freq: 900, endFreq: 1400, dur: 0.07, type: 'triangle', gain: 0.12 }) },
  /** a wild landed in the center */
  wild() { chord([784, 988, 1175, 1568], { dur: 0.3, type: 'sine', gain: 0.12, stagger: 0.06 }) },
  /** a face-off: lower and heavier at first, rising with each step of a cascade */
  faceoff(chain = 1) {
    const lift = Math.pow(1.12, Math.min(chain - 1, 6))
    tone({ freq: 110 * lift, endFreq: 82 * lift, dur: 0.5, type: 'sawtooth', gain: 0.16 })
    tone({ freq: 220 * lift, dur: 0.18, type: 'square', gain: 0.1, when: 0.02 })
    tone({ freq: 330 * lift, dur: 0.22, type: 'square', gain: 0.1, when: 0.16 })
    if (chain > 1) chord([523 * lift, 659 * lift, 784 * lift], { dur: 0.25, type: 'triangle', gain: 0.12, when: 0.3, stagger: 0.05 })
  },
  /** someone won a face-off */
  won() { chord([523, 659, 784], { dur: 0.3, type: 'triangle', gain: 0.16, stagger: 0.06 }) },
  /** GM skipped / undid */
  meh() { tone({ freq: 392, endFreq: 294, dur: 0.3, type: 'sine', gain: 0.12 }) },
  /** game over fanfare */
  win() {
    const notes = [523, 659, 784, 1047, 784, 1047]
    notes.forEach((f, i) => tone({ freq: f, dur: 0.28, type: 'triangle', gain: 0.18, when: i * 0.14 }))
    chord([523, 659, 784], { dur: 1.2, type: 'sine', gain: 0.12, when: notes.length * 0.14 })
  },
}

/** One-tap sound toggle state for the TV. */
export function useSoundToggle() {
  const [on, setOn] = useState(audioReady())
  const toggle = async () => {
    if (on) { disableAudio(); setOn(false) }
    else { await enableAudio(); setOn(audioReady()) }
  }
  return [on, toggle]
}
