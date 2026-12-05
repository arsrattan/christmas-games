// Small synthesized SFX via WebAudio — no audio files.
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
  /** a clue was picked off the board */
  select() { tone({ freq: 523, dur: 0.09, type: 'triangle' }); tone({ freq: 784, dur: 0.14, type: 'triangle', when: 0.08 }) },
  /** buzzers are open */
  open() { tone({ freq: 392, endFreq: 784, dur: 0.25, type: 'sine', gain: 0.18 }) },
  /** someone buzzed in */
  buzz() { tone({ freq: 220, dur: 0.3, type: 'square', gain: 0.14 }); tone({ freq: 330, dur: 0.3, type: 'square', gain: 0.1 }) },
  /** correct answer */
  correct() { chord([523, 659, 784, 1047], { dur: 0.35, type: 'triangle', gain: 0.18, stagger: 0.07 }) },
  /** wrong answer */
  wrong() { tone({ freq: 196, endFreq: 147, dur: 0.45, type: 'sawtooth', gain: 0.12 }) },
  /** Daily Double sting */
  dailyDouble() {
    chord([392, 494, 587, 784, 988], { dur: 0.25, type: 'triangle', gain: 0.16, stagger: 0.09 })
    chord([784, 988, 1175], { dur: 0.7, type: 'sine', gain: 0.14, when: 0.5 })
  },
  /** answer revealed with nobody scoring */
  reveal() { tone({ freq: 440, dur: 0.2, type: 'sine', gain: 0.15 }); tone({ freq: 554, dur: 0.3, type: 'sine', gain: 0.12, when: 0.12 }) },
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
