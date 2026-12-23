import { SYMBOLS } from './symbols.js'
import { makeRng, shuffle } from './rng.js'
import { makeIntro, holdLeft, publicIntro, waitText } from '../../shared/hold.js'

// Multiverse Face-Off engine. Pure state, no sockets: the room calls these methods and
// broadcasts publicState(). Everything here is plain JSON so persist.js can snapshot it.
//
// Rules in one breath: players flip the top card of a shared deck onto their own pile in seat
// order. Only each pile's top card is "showing". Two showing cards with the same symbol (or the
// two symbols on the active wild) face off: each player shouts an example of the OTHER player's
// category, and the winner takes the loser's top card. The loser's next card may set off another
// face-off (a cascade). Wilds go to the center and the flipper goes again. The game ends when
// the deck is empty and nothing is pending.
//
// Two modes. 'forced' (the original): the server spots every match and opens a face-off on every
// screen. 'free' (the default, like the real card game): nobody is told about a match. Flipping
// never stops; players have to spot matches themselves, and the loser (or the GM) records the
// result with claim(). The server only checks quietly that the two cards really match.

const HISTORY_MAX = 25

export class FaceoffGame {
  /**
   * @param {object} o
   * @param {{category: string, symbol: string|null}[]} o.cards  from cards.js
   * @param {string[]} o.playerIds  seat order (join order)
   * @param {string|number} [o.seed]
   * @param {number} [o.wilds=6]
   * @param {number} [o.deal=0]  categories dealt into this game's deck, picked at random from the
   *   pool; 0 (or more than the pool) uses every card
   */
  static create({ cards, playerIds, seed, wilds = 6, deal = 0, matching = 'free' }) {
    const rng = makeRng(seed)
    const g = new FaceoffGame()
    g.cards = []
    if (deal > 0 && deal < cards.length) cards = shuffle(cards.slice(), rng).slice(0, deal)

    // Category cards: fill blank symbols so every symbol appears about equally.
    const counts = Object.fromEntries(SYMBOLS.map(s => [s, 0]))
    for (const c of cards) if (c.symbol) counts[c.symbol]++
    const order = shuffle(cards.map((_, i) => i), rng)
    let rr = 0
    for (const i of order) {
      const c = cards[i]
      let symbol = c.symbol
      if (!symbol) {
        const min = Math.min(...SYMBOLS.map(s => counts[s]))
        // round-robin among the least-used symbols
        for (let k = 0; k < SYMBOLS.length; k++) {
          const s = SYMBOLS[(rr + k) % SYMBOLS.length]
          if (counts[s] === min) { symbol = s; rr = (rr + k + 1) % SYMBOLS.length; break }
        }
        counts[symbol]++
      }
      g.cards.push({ id: g.cards.length, category: c.category, symbol })
    }

    // Wild cards: distinct symbol pairs, each symbol used at most ceil(2n/8) times.
    const pairs = []
    for (let a = 0; a < SYMBOLS.length; a++) for (let b = a + 1; b < SYMBOLS.length; b++) pairs.push([SYMBOLS[a], SYMBOLS[b]])
    shuffle(pairs, rng)
    const cap = Math.max(1, Math.ceil((2 * wilds) / SYMBOLS.length))
    const used = Object.fromEntries(SYMBOLS.map(s => [s, 0]))
    let made = 0
    for (const [a, b] of pairs) {
      if (made >= wilds) break
      if (used[a] >= cap || used[b] >= cap) continue
      used[a]++; used[b]++; made++
      g.cards.push({ id: g.cards.length, wild: true, symbols: [a, b] })
    }

    g.deck = shuffle(g.cards.map(c => c.id), rng) // top of the deck = end of the array
    g.totalCards = g.cards.length
    g.seats = playerIds.map(playerId => ({ playerId, pile: [], won: [], bonus: 0 }))
    g.turn = 0
    g.anchor = 0
    g.wild = null
    g.wildsSpent = []
    g.discard = []
    g.faceoff = null
    g.skipped = []
    g.history = []
    g.nextFaceoffId = 1
    g.free = matching !== 'forced'
    g.paused = false
    g.over = false
    g.lastResult = null
    g.lastFlip = null
    g.stats = { flips: 0, wildsFlipped: 0, faceoffs: 0, cascades: 0, maxChain: 0 }
    // pop-up explainers: the first face-off, cascade and wild of the game each get a card
    g.runId = Date.now().toString(36)
    g.seen = []
    g.intro = null
    return g
  }

  /** Rebuild from toJSON() output (snapshot restore). */
  static restore(json) {
    const g = Object.assign(new FaceoffGame(), JSON.parse(JSON.stringify(json)))
    g.check()
    return g
  }

  toJSON() {
    const out = {}
    for (const k of Object.keys(this)) out[k] = this[k]
    return out
  }

  // ---------- helpers ----------
  seatIndex(playerId) { return this.seats.findIndex(s => s.playerId === playerId) }
  seatOf(playerId) { return this.seats.find(s => s.playerId === playerId) || null }
  top(seat) { return seat.pile.length ? this.cards[seat.pile[seat.pile.length - 1]] : null }
  get turnPlayerId() { return this.seats.length ? this.seats[this.turn % this.seats.length].playerId : null }

  matches(x, y) {
    if (x === y) return true
    const w = this.wild != null ? this.cards[this.wild].symbols : null
    return !!w && ((x === w[0] && y === w[1]) || (x === w[1] && y === w[0]))
  }

  pairKey(c1, c2) { return [c1.id, c2.id].sort((a, b) => a - b).join('|') }

  /** Forget skipped pairs whose two cards are no longer both showing. */
  prune() {
    const showing = new Set(this.seats.map(s => this.top(s)?.id).filter(id => id != null))
    this.skipped = this.skipped.filter(k => k.split('|').every(id => showing.has(Number(id))))
  }

  /** First matching pair, walking seats in turn order from `anchor`. */
  findPair() {
    const n = this.seats.length
    const order = Array.from({ length: n }, (_, i) => (this.anchor + i) % n)
    for (let i = 0; i < n; i++) {
      const A = this.seats[order[i]]
      const ca = this.top(A)
      if (!ca) continue
      for (let j = i + 1; j < n; j++) {
        const B = this.seats[order[j]]
        const cb = this.top(B)
        if (!cb || !this.matches(ca.symbol, cb.symbol)) continue
        if (this.skipped.includes(this.pairKey(ca, cb))) continue
        return [A, B, ca, cb]
      }
    }
    return null
  }

  /** Open the next face-off (or finish the game). `chain` counts consecutive face-offs since a flip. */
  advance(chain) {
    this.prune()
    if (this.free) {
      // nobody is told about matches; the game ends once the deck is out and none are left to play
      this.faceoff = null
      if (!this.deck.length && !this.findPair()) this.over = true
      this.check()
      return
    }
    const pair = this.findPair()
    if (pair) {
      const [A, B, ca, cb] = pair
      this.faceoff = { id: this.nextFaceoffId++, a: A.playerId, b: B.playerId, cards: [ca.id, cb.id], chain }
      this.stats.faceoffs++
      if (chain > 1) this.stats.cascades++
      this.stats.maxChain = Math.max(this.stats.maxChain, chain)
      this.introduce(chain > 1 ? 'cascade' : 'faceoff')
    } else {
      this.faceoff = null
      if (!this.deck.length) this.over = true
    }
    this.check()
  }

  /** Flag a mechanic for its pop-up card, once per game. */
  introduce(id) {
    this.seen ||= []
    if (this.seen.includes(id)) return
    this.seen.push(id)
    this.intro = makeIntro(id, this.runId)
  }

  /** ms left on the pop-up card; flips and concessions wait for it. */
  holdMs() { return holdLeft(this.intro) }

  snapshot() {
    const { deck, seats, turn, anchor, wild, wildsSpent, discard, faceoff, skipped, over, lastResult } = this
    this.history.push(JSON.parse(JSON.stringify({ deck, seats, turn, anchor, wild, wildsSpent, discard, faceoff, skipped, over, lastResult })))
    if (this.history.length > HISTORY_MAX) this.history.shift()
  }

  /** Card conservation: throws if a card was lost or duplicated (a bug, never a player error). */
  check() {
    const ids = [
      ...this.deck,
      ...this.seats.flatMap(s => [...s.pile, ...s.won]),
      ...(this.wild != null ? [this.wild] : []),
      ...this.wildsSpent,
      ...this.discard,
    ]
    if (ids.length !== this.totalCards || new Set(ids).size !== this.totalCards) {
      throw new Error(`card conservation broken: ${ids.length} / ${new Set(ids).size} of ${this.totalCards}`)
    }
  }

  // ---------- actions (return an error string, or null on success) ----------

  flip(playerId) {
    if (this.over) return 'The game is over'
    if (this.paused) return 'Paused: hang on a sec'
    if (this.faceoff) return 'Finish the face-off first!'
    if (!this.deck.length) return 'The deck is empty'
    if (this.turnPlayerId !== playerId) return "It's not your turn"
    if (this.holdMs()) return waitText(this.holdMs())
    const si = this.seatIndex(playerId)
    const card = this.cards[this.deck.pop()]
    this.history = [] // undo only covers face-off results since the last flip
    this.stats.flips++
    this.lastResult = null
    this.intro = null
    if (card.wild) {
      if (this.wild != null) this.wildsSpent.push(this.wild)
      this.wild = card.id
      this.stats.wildsFlipped++
      this.lastFlip = { n: this.stats.flips, playerId, wild: true, symbols: card.symbols }
      // same player goes again; the new wild may connect cards already showing
    } else {
      this.seats[si].pile.push(card.id)
      this.lastFlip = { n: this.stats.flips, playerId, wild: false, symbol: card.symbol, category: card.category }
      this.turn = (si + 1) % this.seats.length
    }
    this.anchor = si
    this.advance(1)
    // a first face-off outranks the wild's card; the wild gets its turn on a later flip
    if (card.wild && !this.intro) this.introduce('wild')
    return null
  }

  /** The face-off winner takes the loser's top card. */
  resolve(winnerId, faceoffId, claimLoserId) {
    if (this.free) return this.claim(winnerId, claimLoserId)
    const f = this.faceoff
    if (!f) return 'No face-off right now'
    if (faceoffId != null && Number(faceoffId) !== f.id) return 'That face-off is already decided'
    if (winnerId !== f.a && winnerId !== f.b) return "They're not in this face-off"
    const loserId = winnerId === f.a ? f.b : f.a
    const W = this.seatOf(winnerId), L = this.seatOf(loserId)
    this.snapshot()
    const cardId = L.pile.pop()
    W.won.push(cardId)
    this.lastResult = { faceoffId: f.id, winnerId, loserId, category: this.cards[cardId].category, symbol: this.cards[cardId].symbol }
    this.anchor = this.seatIndex(loserId)
    this.advance(f.chain + 1)
    return null
  }

  /**
   * Free play: record a face-off the players found themselves. The loser's top card goes to the
   * winner. Rejected (quietly, as a toast) if the two showing cards don't actually match.
   */
  claim(winnerId, loserId) {
    if (this.over) return 'The game is over'
    if (this.paused) return 'Paused: hang on a sec'
    if (!winnerId || !loserId || winnerId === loserId) return 'Pick who won'
    const W = this.seatOf(winnerId), L = this.seatOf(loserId)
    if (!W || !L) return "They're not in this game"
    const cw = this.top(W), cl = this.top(L)
    if (!cw || !cl) return 'Both players need a card showing'
    if (!this.matches(cw.symbol, cl.symbol)) return "Those two cards don't match: no face-off"
    this.snapshot()
    const cardId = L.pile.pop()
    W.won.push(cardId)
    this.stats.faceoffs++
    this.lastResult = { winnerId, loserId, category: this.cards[cardId].category, symbol: this.cards[cardId].symbol, claimed: true }
    this.advance(1)
    return null
  }

  /** "They got me": the tapping player loses. */
  concede(playerId, faceoffId, winnerId) {
    if (this.free) return this.claim(winnerId, playerId)
    const f = this.faceoff
    if (!f) return 'No face-off right now'
    if (faceoffId != null && Number(faceoffId) !== f.id) return 'That face-off is already decided'
    if (this.paused) return 'Paused: hang on a sec'
    if (playerId !== f.a && playerId !== f.b) return "You're not in this face-off"
    if (this.holdMs()) return waitText(this.holdMs())
    return this.resolve(playerId === f.a ? f.b : f.a, f.id)
  }

  /** GM: nobody wins, no card moves; this exact pair of cards won't face off again. */
  skip(faceoffId) {
    const f = this.faceoff
    if (!f) return 'No face-off right now'
    if (faceoffId != null && Number(faceoffId) !== f.id) return 'That face-off is already decided'
    this.snapshot()
    this.skipped.push(this.pairKey(this.cards[f.cards[0]], this.cards[f.cards[1]]))
    this.lastResult = { faceoffId: f.id, skipped: true, aId: f.a, bId: f.b }
    this.advance(f.chain + 1)
    return null
  }

  /** GM: take back the last face-off result (only until the next flip). */
  undo() {
    const snap = this.history.pop()
    if (!snap) return 'Nothing to undo since the last flip (use ±1 to fix a score)'
    const bonus = new Map(this.seats.map(s => [s.playerId, s.bonus])) // ±1 fixes aren't part of the undo
    Object.assign(this, snap)
    for (const s of this.seats) s.bonus = bonus.get(s.playerId) ?? s.bonus
    // a fresh id, so a late tap on the old face-off can't land on the restored one
    if (this.faceoff) this.faceoff = { ...this.faceoff, id: this.nextFaceoffId++ }
    this.lastResult = { undone: true }
    this.check()
    return null
  }

  setPaused(on) { this.paused = !!on; return null }

  adjust(playerId, delta) {
    const s = this.seatOf(playerId)
    if (!s) return 'No such player'
    const d = Math.sign(Math.trunc(Number(delta)) || 0)
    if (!d) return 'Use +1 or -1'
    s.bonus += d
    return null
  }

  /** Late joiner: new seat at the end of the rotation. */
  addSeat(playerId) {
    if (this.seatOf(playerId)) return
    this.seats.push({ playerId, pile: [], won: [], bonus: 0 })
    this.history = [] // undo snapshots don't know about this seat
  }

  /** Kicked player: their cards leave play; the turn and any face-off move on. */
  removeSeat(playerId) {
    const i = this.seatIndex(playerId)
    if (i < 0) return
    const [s] = this.seats.splice(i, 1)
    this.discard.push(...s.pile, ...s.won)
    this.history = []
    const n = this.seats.length
    if (!n) { this.turn = 0; this.anchor = 0; this.faceoff = null; this.check(); return }
    if (i < this.turn) this.turn--
    this.turn %= n
    if (i < this.anchor) this.anchor--
    this.anchor %= n
    const f = this.faceoff
    if (f && (f.a === playerId || f.b === playerId)) this.advance(f.chain)
    else if (!f) this.advance(1)
    this.check()
  }

  // ---------- views ----------

  showing(seat) {
    const c = this.top(seat)
    return c ? { id: c.id, category: c.category, symbol: c.symbol } : null
  }

  /** Everything clients may see. The deck's contents never leave the server. */
  publicState(nameOf, connectedOf, heroOf = () => null) {
    const f = this.faceoff
    const side = (pid, other) => {
      const s = this.seatOf(pid), o = this.seatOf(other)
      const mine = this.top(s), theirs = this.top(o)
      return { id: pid, name: nameOf(pid), heroId: heroOf(pid), symbol: mine?.symbol, category: mine?.category, mustName: theirs?.category }
    }
    const seats = this.seats.map((s, i) => ({
      id: s.playerId,
      name: nameOf(s.playerId),
      heroId: heroOf(s.playerId),
      connected: connectedOf(s.playerId),
      seat: i,
      showing: this.showing(s),
      pileCount: s.pile.length,
      wonCount: s.won.length,
      bonus: s.bonus,
      score: s.won.length + s.bonus,
    }))
    return {
      seats,
      turnPlayerId: this.turnPlayerId,
      deckCount: this.deck.length,
      totalCards: this.totalCards,
      wild: this.wild != null ? { id: this.wild, symbols: this.cards[this.wild].symbols } : null,
      wildsSpent: this.wildsSpent.length,
      discardCount: this.discard.length,
      faceoff: f ? { id: f.id, chain: f.chain, a: side(f.a, f.b), b: side(f.b, f.a) } : null,
      lastResult: this.lastResult ? { ...this.lastResult } : null,
      lastFlip: this.lastFlip ? { ...this.lastFlip } : null,
      free: !!this.free,
      paused: this.paused,
      over: this.over,
      canUndo: this.history.length > 0,
      stats: { ...this.stats },
      intro: publicIntro(this.intro),
    }
  }

  /** Final order: score, then seat order. */
  standings(nameOf) {
    return this.seats
      .map((s, i) => ({ id: s.playerId, name: nameOf(s.playerId), score: s.won.length + s.bonus, wonCount: s.won.length, seat: i }))
      .sort((a, b) => b.score - a.score || a.seat - b.seat)
  }
}

