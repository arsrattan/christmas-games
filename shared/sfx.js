// The night's stings and jingles: sleigh bells and glockenspiel for the Christmas side, brass
// and timpani for the superhero side. All original motifs, except the victory jingle's tag,
// which quotes the opening of "Jingle Bells" (1857, public domain). Built on shared/audio.js.
import { bell, sleigh, brass, timpani, cymbal, whoosh, duck, NOTE } from './audio.js'

const arp = (notes, { step = 0.07, when = 0, ...o } = {}) => notes.forEach((n, i) => bell(n, { when: when + i * step, ...o }))

/** A heroic brass fanfare (original): pickup, rise, a held major chord, timpani under it. */
function fanfare(when = 0) {
  timpani('C2', { when, gain: 0.3 })
  brass(['G3', 'C4'], { when, dur: 0.16 })
  brass(['G3', 'C4'], { when: when + 0.18, dur: 0.12 })
  brass(['C4', 'E4', 'G4'], { when: when + 0.32, dur: 0.3 })
  timpani('G2', { when: when + 0.32, gain: 0.24 })
  brass(['D4', 'F4', 'A4'], { when: when + 0.66, dur: 0.16 })
  brass(['E4', 'G4', 'B4'], { when: when + 0.84, dur: 0.16 })
  brass(['C4', 'E4', 'G4', 'C5'], { when: when + 1.02, dur: 1.0, gain: 0.1 })
  timpani('C2', { when: when + 1.02, gain: 0.34 })
  cymbal({ when: when + 1.02, gain: 0.06, decay: 1.6 })
}

export const sfx = {
  /** sound switched on */
  hello() { arp(['C6', 'E6', 'G6'], { step: 0.06, gain: 0.12 }); sleigh({ when: 0.1, dur: 0.3, shakes: 3, gain: 0.06 }) },

  /** a pop-up card explaining a new mechanic */
  card() { duck(1.2); whoosh({ dur: 0.25, from: 800, to: 4000, gain: 0.06 }); arp(['G5', 'C6', 'E6', 'G6'], { step: 0.08, when: 0.12, gain: 0.12 }); sleigh({ when: 0.12, dur: 0.4, shakes: 4, gain: 0.07 }) },

  // ---------- Jeopardy ----------
  /** a clue was picked off the board */
  select() { duck(0.8); bell('G5', { gain: 0.14 }); bell('D6', { when: 0.1, gain: 0.14 }); sleigh({ when: 0.1, dur: 0.25, shakes: 2, gain: 0.05 }) },
  /** buzzers are open */
  open() { duck(1); sleigh({ dur: 0.55, shakes: 6, gain: 0.11 }); arp(['C6', 'E6', 'G6', 'C7'], { step: 0.05, gain: 0.1 }) },
  /** someone buzzed in: a brass hit */
  buzz() { duck(1); brass(['G3', 'D4', 'G4'], { dur: 0.32, gain: 0.11 }); timpani('G2', { gain: 0.3 }) },
  /** correct answer: bells, sleigh bells and a warm brass chord */
  correct() {
    duck(1.6)
    arp(['C5', 'E5', 'G5', 'C6', 'E6'], { step: 0.065, gain: 0.13 })
    sleigh({ when: 0.05, dur: 0.7, shakes: 7, gain: 0.1 })
    brass(['C4', 'E4', 'G4'], { when: 0.3, dur: 0.6, gain: 0.07 })
  },
  /** wrong answer: the villain's low brass slide */
  wrong() {
    duck(1.4)
    ;['Bb2', 'A2', 'Ab2'].forEach((n, i) => brass([n, NOTE5(n)], { when: i * 0.26, dur: 0.2, gain: 0.09, bright: 900 }))
    brass(['G2', 'D3'], { when: 0.78, dur: 0.6, gain: 0.1, bright: 700 })
    timpani('G1', { when: 0.78, gain: 0.25 })
  },
  /** Daily Double: a timpani roll into a fanfare */
  dailyDouble() {
    duck(2.8)
    for (let i = 0; i < 8; i++) timpani('G2', { when: i * 0.06, gain: 0.08 + i * 0.025, decay: 0.3 })
    cymbal({ gain: 0.05, swell: 0.5, decay: 0.4 })
    fanfare(0.5)
    arp(['C6', 'E6', 'G6', 'C7'], { step: 0.06, when: 1.55, gain: 0.1 })
  },
  /** an Infinity Stone: a mysterious shimmer, then a heroic chord */
  stone() {
    duck(2.6)
    arp(['A5', 'C6', 'E6', 'A6', 'C7', 'E7'], { step: 0.05, gain: 0.09 })
    cymbal({ gain: 0.05, swell: 0.6, decay: 0.5 })
    brass(['A3', 'C4', 'E4'], { when: 0.55, dur: 0.5, gain: 0.08, bright: 1600 })
    brass(['F3', 'C4', 'F4', 'A4'], { when: 1.1, dur: 1.0, gain: 0.1 })
    timpani('F2', { when: 1.1, gain: 0.32 })
    sleigh({ when: 1.1, dur: 0.8, shakes: 8, gain: 0.08 })
  },
  /** answer revealed with nobody scoring */
  reveal() { bell('E5', { gain: 0.12 }); bell('G5', { when: 0.14, gain: 0.1 }) },
  /** game over: fanfare, then sleigh bells and a few bars of "Jingle Bells" on the glockenspiel */
  win() {
    duck(5)
    fanfare(0)
    const jb = [['E5', 0], ['E5', 1], ['E5', 2], ['E5', 4], ['E5', 5], ['E5', 6], ['E5', 8], ['G5', 9], ['C5', 10], ['D5', 11.5], ['E5', 12]]
    jb.forEach(([n, beat]) => bell(n, { when: 2.1 + beat * 0.2, gain: 0.14, decay: beat === 12 ? 1.8 : 0.9 }))
    for (let b = 0; b < 13; b += 2) sleigh({ when: 2.1 + b * 0.2, dur: 0.18, shakes: 2, gain: 0.07 })
    brass(['C4', 'E4', 'G4'], { when: 2.1 + 12 * 0.2, dur: 1.1, gain: 0.07 })
  },

  // ---------- Face-Off ----------
  /** a card was flipped: a quick swish and a tick */
  flip() { whoosh({ dur: 0.16, from: 1200, to: 5000, gain: 0.12 }); bell('C7', { when: 0.12, gain: 0.1, decay: 0.4 }) },
  /** a wild card landed: a magic shimmer */
  wild() { duck(1.4); arp(['C6', 'D6', 'E6', 'G6', 'A6', 'C7', 'D7', 'E7'], { step: 0.035, gain: 0.09 }); sleigh({ when: 0.2, dur: 0.6, shakes: 6, gain: 0.09 }) },
  /** a face-off: a brass-and-timpani hit, a step higher with every link of a cascade */
  faceoff(chain = 1) {
    duck(1.6)
    const k = Math.min(chain - 1, 6)
    const up = n => NOTE_UP(n, k * 2)
    whoosh({ dur: 0.22, from: 300, to: 2500, gain: 0.08 })
    timpani(up('D2'), { when: 0.18, gain: 0.34 })
    brass([up('D3'), up('A3'), up('D4')], { when: 0.18, dur: 0.22, gain: 0.11 })
    brass([up('F3'), up('C4'), up('F4')], { when: 0.44, dur: 0.4, gain: 0.11 })
    if (chain > 1) arp([up('D5'), up('F5'), up('A5'), up('D6')], { step: 0.05, when: 0.5, gain: 0.1 })
  },
  /** someone won a face-off */
  won() { arp(['G5', 'B5', 'D6', 'G6'], { step: 0.06, gain: 0.12 }); sleigh({ dur: 0.4, shakes: 4, gain: 0.08 }) },
  /** GM skipped / undid */
  meh() { bell('E5', { gain: 0.09 }); bell('C5', { when: 0.16, gain: 0.08 }) },
}

// note helpers that work on note names
function NOTE5(n) { return NOTE(n) * 1.5 } // a fifth above
function NOTE_UP(n, semis) { return NOTE(n) * 2 ** (semis / 12) }
