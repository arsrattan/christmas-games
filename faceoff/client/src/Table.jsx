import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { factionOf, TeamIcon } from './components.jsx'
import { Gem, WildPair, GEMS } from './Gem.jsx'
import { heroById } from '../../../shared/heroes.js'

// The TV's card table: seats around an oval like a poker table (turn order runs clockwise from
// the top), the draw deck and the wild card in the middle. When someone flips, one card flies
// off the deck to their seat and turns over there; nothing else on the table moves.

const SEAT_ASPECT = 1.45 // seat width / height
// The seat path is a superellipse: 2 = ellipse, higher = closer to a rounded rectangle. Each table
// size tries a few shapes (and whether a seat or a gap sits at the top center) and keeps the one
// with the biggest seats.
const SHAPES = [2.4, 3.2, 4.5]

const reduceMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/** n points evenly spaced (by arc length) around a superellipse with semi-axes a, b. */
function rim(n, a, b, sq, phase) {
  const N = 720
  const pts = []
  for (let i = 0; i <= N; i++) {
    const t = -Math.PI / 2 + (i / N) * Math.PI * 2 // from the top, clockwise on screen
    const c = Math.cos(t), s = Math.sin(t)
    pts.push([a * Math.sign(c) * Math.abs(c) ** (2 / sq), b * Math.sign(s) * Math.abs(s) ** (2 / sq)])
  }
  const len = [0]
  for (let i = 1; i <= N; i++) len.push(len[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]))
  const total = len[N]
  const out = []
  let j = 0
  for (let k = 0; k < n; k++) {
    const want = total * (((k + phase) / n) % 1) // phase 0: a seat at the top center; .5: a gap there
    while (j < N && len[j + 1] < want) j++
    const f = (want - len[j]) / ((len[j + 1] - len[j]) || 1)
    out.push([pts[j][0] + (pts[j + 1][0] - pts[j][0]) * f, pts[j][1] + (pts[j + 1][1] - pts[j][1]) * f])
  }
  return out
}

/** The biggest seats that fit around the table without touching. */
export function layoutTable(n, W, H) {
  let best = null
  const consider = lay => { if (lay && (!best || lay.w > best.w * 1.01)) best = lay }
  for (const sq of SHAPES) for (const phase of [0.5, 0]) consider(layoutWith(n, W, H, sq, phase))
  consider(layoutRows(n, W, H))
  return withMiddle(best, W, H)
}

const gapFor = (W, H) => Math.max(6, Math.min(W, H) * 0.014)
const maxSeatW = (W, H) => Math.min(W * 0.2, H * 0.3 * SEAT_ASPECT) // small tables keep a big middle

/**
 * Bigger tables: a bowed row along the top and the bottom with a short column at each end, so
 * the seats can be bigger than on a pure oval. Turn order still runs clockwise from the top left.
 */
function layoutRows(n, W, H) {
  if (n < 6) return null
  const gap = gapFor(W, H)
  const BOW = 0.4 // the row's end seats sit this many seat-heights in toward the middle
  let best = null
  for (let sides = 2; sides <= n - 2; sides++) {
    const left = Math.floor(sides / 2), right = sides - left
    const rest = n - sides, top = Math.ceil(rest / 2), bottom = rest - top
    if (sides > rest) break // mostly rows, or it stops looking like a table
    const rowW = k => (W - (k + 1) * gap) / k
    let w = Math.min(rowW(top), rowW(bottom), maxSeatW(W, H), ((H - (right + 3) * gap) / (right + 2 + 2 * BOW)) * SEAT_ASPECT)
    if (W - 2 * (w + gap) < W * 0.3) w = (W * 0.7) / 2 - gap
    const symmetric = left === right
    if (!best || w > best.w * 1.01 || (symmetric && !best.symmetric && w > best.w * 0.97)) best = { w, left, right, top, bottom, symmetric }
  }
  const { w, left, right, top, bottom } = best
  const h = w / SEAT_ASPECT, bow = BOW * h
  const row = (k, y, dir) => Array.from({ length: k }, (_, i) => {
    const x = k === 1 ? W / 2 : gap + w / 2 + (i * (W - 2 * gap - w)) / (k - 1)
    const off = k === 1 ? 0 : bow * ((x - W / 2) / (W / 2 - gap - w / 2)) ** 2
    return [x, y + dir * off]
  })
  const col = (k, x) => {
    const y0 = gap + h + bow + gap + h / 2, y1 = H - gap - h - bow - gap - h / 2
    return Array.from({ length: k }, (_, i) => [x, k === 1 ? H / 2 : y0 + (i * (y1 - y0)) / (k - 1)])
  }
  const pos = [
    ...row(top, gap / 2 + h / 2, 1), // left to right
    ...col(right, W - gap - w / 2), // top to bottom
    ...row(bottom, H - gap / 2 - h / 2, -1).reverse(), // right to left
    ...col(left, gap + w / 2).reverse(), // bottom to top
  ]
  return { w, h, pos, gap }
}

/** The middle: the centered box that clears every seat and best fits the deck and wild card. */
function withMiddle(lay, W, H) {
  const { gap } = lay
  const clear = (hw, hh) => lay.pos.every(([x, y]) => Math.abs(x - W / 2) >= hw + lay.w / 2 + gap || Math.abs(y - H / 2) >= hh + lay.h / 2 + gap)
  let best = { hw: 0, hh: 0, score: 0 }
  for (const ratio of [0.6, 0.8, 1, 1.25, 1.6, 2, 2.6, 3.4]) { // width / height
    let a = 0, b = Math.max(W, H)
    for (let i = 0; i < 20; i++) {
      const m = (a + b) / 2
      if (m * ratio <= W / 2 && m <= H / 2 && clear(m * ratio, m)) a = m
      else b = m
    }
    const score = Math.min(a * ratio / 1.3, a) // the content is about 1.3 : 1
    if (score > best.score) best = { hw: a * ratio, hh: a, score }
  }
  return { ...lay, middle: { left: W / 2 - best.hw, top: H / 2 - best.hh, width: best.hw * 2, height: best.hh * 2 } }
}

function layoutWith(n, W, H, sq, phase) {
  const gap = gapFor(W, H)
  const place = w => {
    const h = w / SEAT_ASPECT
    return { w, h, pos: rim(n, W / 2 - w / 2, H / 2 - h / 2, sq, phase).map(([x, y]) => [x + W / 2, y + H / 2]) }
  }
  const fits = ({ w, h, pos }) => {
    if (h * 2 + gap * 2 > H * 0.86 || w * 2 + gap * 2 > W * 0.7) return false // leave the middle for the deck
    for (let i = 0; i < pos.length; i++) {
      for (let k = i + 1; k < pos.length; k++) {
        if (Math.abs(pos[i][0] - pos[k][0]) < w + gap && Math.abs(pos[i][1] - pos[k][1]) < h + gap) return false
      }
    }
    return true
  }
  let lo = Math.min(W, H) * 0.05, hi = maxSeatW(W, H)
  for (let i = 0; i < 22; i++) {
    const mid = (lo + hi) / 2
    if (fits(place(mid))) lo = mid
    else hi = mid
  }
  return { ...place(lo), gap }
}

function useSize(ref) {
  const [size, setSize] = useState(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return undefined
    const read = () => setSize(s => (s && s.W === el.clientWidth && s.H === el.clientHeight ? s : { W: el.clientWidth, H: el.clientHeight }))
    read()
    const ro = new ResizeObserver(read)
    ro.observe(el)
    return () => ro.disconnect()
  }, [ref])
  return size
}

export function Table({ state }) {
  const g = state.game
  const ref = useRef(null)
  const size = useSize(ref)
  const n = g.seats.length
  const lay = size && n ? layoutTable(n, size.W, size.H) : null
  const turn = g.seats.find(s => s.id === g.turnPlayerId)
  const inFaceoff = new Set(g.faceoff ? [g.faceoff.a.id, g.faceoff.b.id] : [])
  const leader = Math.max(0, ...g.seats.map(s => s.score))
  const deckRef = useRef(null)
  const wildRef = useRef(null)
  const seatRefs = useRef(new Map())
  useFlight(ref, deckRef, wildRef, seatRefs, g.lastFlip)

  return (
    <div className="fo-table" ref={ref}>
      {lay && (
        <>
          <div className="fo-felt" style={{ left: lay.w * 0.42, right: lay.w * 0.42, top: lay.h * 0.42, bottom: lay.h * 0.42 }} aria-hidden="true" />
          <div className="fo-middle" style={lay.middle}>
            <div className="fo-turn"><span className="mono">Up next</span><b>{turn ? turn.name : '—'}</b></div>
            <div className="fo-piles">
              <Deck count={g.deckCount} total={g.totalCards} deckRef={deckRef} />
              <WildSlot wild={g.wild} slotRef={wildRef} />
            </div>
            <LastResult g={g} />
          </div>
          {g.seats.map((s, i) => (
            <div
              key={s.id}
              className="fo-seat-pos"
              style={{ left: lay.pos[i][0] - lay.w / 2, top: lay.pos[i][1] - lay.h / 2, width: lay.w, height: lay.h }}
              ref={el => (el ? seatRefs.current.set(s.id, el) : seatRefs.current.delete(s.id))}
            >
              <SeatCard
                s={s}
                team={factionOf(state.teams, s.heroId)}
                turn={s.id === g.turnPlayerId}
                hot={inFaceoff.has(s.id)}
                leader={s.score > 0 && s.score === leader}
                flipped={g.lastFlip && !g.lastFlip.wild && g.lastFlip.playerId === s.id ? g.lastFlip.n : 0}
              />
            </div>
          ))}
        </>
      )}
    </div>
  )
}

/** The draw pile: a few card backs stacked up (fewer as it runs down) with the count on top. */
function Deck({ count, total, deckRef }) {
  const layers = count > 0 ? Math.max(1, Math.min(5, Math.ceil((count / Math.max(total, 1)) * 5))) : 0
  return (
    <div className="fo-deck">
      <div className="fo-deck-stack" ref={deckRef}>
        {count === 0 && <div className="fo-cardback empty" />}
        {Array.from({ length: layers }, (_, i) => (
          <div key={i} className="fo-cardback" style={{ '--i': layers - 1 - i }} />
        ))}
        <div className="fo-deck-count"><b>{count}</b><span>{count === 1 ? 'card left' : 'cards left'}</span></div>
      </div>
      <span className="mono">Draw deck</span>
    </div>
  )
}

function WildSlot({ wild, slotRef }) {
  return (
    <div className="fo-wildslot">
      <div className={`fo-wildcard${wild ? '' : ' empty'}`} ref={slotRef}>
        {wild ? (
          <>
            <span className="fo-wild-label">Wild</span>
            <WildPair key={wild.id} symbols={wild.symbols} size="2.6em" />
            <span className="fo-wild-sub">these two match</span>
          </>
        ) : <span className="fo-wild-sub">Wild cards land here</span>}
      </div>
      <span className="mono">Wild card</span>
    </div>
  )
}

function SeatCard({ s, team, turn, hot, leader, flipped }) {
  const cardRef = useRef(null)
  const shown = useRef({ id: s.showing?.id ?? null, flipped })
  // Animate only this seat's own change: a flip turns the card over (after it flies in from the
  // deck); a card revealed underneath (after losing a face-off) just fades in. Nothing on mount.
  useEffect(() => {
    const was = shown.current
    const id = s.showing?.id ?? null
    shown.current = { id, flipped }
    const el = cardRef.current
    if (!el || reduceMotion() || typeof el.animate !== 'function') return
    if (flipped && flipped !== was.flipped) {
      el.animate(
        [{ transform: 'perspective(700px) rotateY(90deg)', opacity: 0.3 }, { transform: 'perspective(700px) rotateY(0deg)', opacity: 1 }],
        { duration: 420, delay: FLIGHT_MS - 60, easing: 'cubic-bezier(.2, 1.3, .4, 1)', fill: 'backwards' },
      )
    } else if (id !== was.id && id != null) {
      el.animate([{ opacity: 0.25 }, { opacity: 1 }], { duration: 350, easing: 'ease-out' })
    }
  }, [s.showing?.id, flipped])

  return (
    <div className={`fo-seat${turn ? ' turn' : ''}${hot ? ' hot' : ''}${s.connected ? '' : ' offline'}`} style={s.showing ? { '--gem-c': GEMS[s.showing.symbol].color } : undefined}>
      <div className="fo-seat-in">
        <div className="fo-seat-head">
          {team?.icon
            ? <span title={heroById(s.heroId).name} style={{ display: 'contents' }}><TeamIcon team={team} /></span>
            : team?.color && <span className="fo-fdot" style={{ background: team.color }} title={heroById(s.heroId).name} />}
          <span className="fo-name">{s.name}{leader && <span className="fo-crown" title="Leading"> ★</span>}</span>
          <span className="fo-won" title="Cards won">{s.score}</span>
        </div>
        <div className={`fo-card${s.showing ? '' : ' empty'}`} ref={cardRef}>
          {s.showing ? (
            <>
              <Gem symbol={s.showing.symbol} size="2.3em" />
              <span className="fo-cat">{s.showing.category}</span>
            </>
          ) : <span className="muted">{turn ? 'your flip' : 'no card'}</span>}
        </div>
      </div>
    </div>
  )
}

const FLIGHT_MS = 420

/** On each flip, a card back flies from the deck to the flipper's seat (or the wild slot). */
function useFlight(tableRef, deckRef, wildRef, seatRefs, lastFlip) {
  const seen = useRef(lastFlip?.n ?? 0)
  useEffect(() => {
    const n = lastFlip?.n ?? 0
    const was = seen.current
    seen.current = n
    if (!n || n <= was || reduceMotion()) return
    const table = tableRef.current, deck = deckRef.current
    const target = lastFlip.wild ? wildRef.current : seatRefs.current.get(lastFlip.playerId)?.querySelector('.fo-card')
    if (!table || !deck || !target || typeof table.animate !== 'function') return
    const box = table.getBoundingClientRect()
    const from = deck.getBoundingClientRect(), to = target.getBoundingClientRect()
    const card = document.createElement('div')
    card.className = 'fo-cardback fo-flying'
    Object.assign(card.style, { left: `${from.left - box.left}px`, top: `${from.top - box.top}px`, width: `${from.width}px`, height: `${from.height}px` })
    table.appendChild(card)
    const dx = to.left + to.width / 2 - (from.left + from.width / 2)
    const dy = to.top + to.height / 2 - (from.top + from.height / 2)
    const scale = Math.min(to.width / from.width, to.height / from.height, 1.4)
    const anim = card.animate(
      [
        { transform: 'translate(0, 0) rotate(0deg) scale(1)', opacity: 1 },
        { transform: `translate(${dx * 0.55}px, ${dy * 0.55 - 30}px) rotate(${dx > 0 ? 8 : -8}deg) scale(${(1 + scale) / 2})`, opacity: 1, offset: 0.55 },
        { transform: `translate(${dx}px, ${dy}px) rotate(0deg) scale(${scale})`, opacity: 0.85 },
      ],
      { duration: FLIGHT_MS, easing: 'cubic-bezier(.3, .7, .4, 1)' },
    )
    anim.onfinish = anim.oncancel = () => card.remove()
  }, [lastFlip?.n]) // eslint-disable-line
}

/** "Dom beats Priya" for a few seconds after each result. */
function LastResult({ g }) {
  const r = g.lastResult
  const [visible, setVisible] = useState(false)
  const key = r ? JSON.stringify(r) : ''
  useEffect(() => {
    if (!r) { setVisible(false); return undefined }
    setVisible(true)
    const t = setTimeout(() => setVisible(false), 4500)
    return () => clearTimeout(t)
  }, [key]) // eslint-disable-line
  if (!r || !visible) return <div className="fo-result" />
  const name = id => g.seats.find(s => s.id === id)?.name || '?'
  let text
  if (r.winnerId) text = <><b>{name(r.winnerId)}</b> beats {name(r.loserId)}</>
  else if (r.skipped) text = <>Face-off skipped</>
  else if (r.undone) text = <>Last result undone</>
  return <div className="fo-result show" key={key}>{text}</div>
}
