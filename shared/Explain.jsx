import React, { Fragment, useEffect, useRef, useState } from 'react'
import { RULES, MECHANICS } from './rules.js'
import { sfx } from './sfx.js'
import './explain.css'

/** "**bold** text" -> React nodes. */
export function rich(text) {
  return String(text).split(/(\*\*[^*]+\*\*)/).map((part, i) =>
    part.startsWith('**') && part.endsWith('**') ? <b key={i}>{part.slice(2, -2)}</b> : <Fragment key={i}>{part}</Fragment>)
}

/** The lobby rules panel. `compact` drops the overview (phones that already show it). */
export function HowToPlay({ game, title = 'How to play', compact = false, className = '' }) {
  const r = RULES[game]
  if (!r) return null
  return (
    <section className={`panel how-to-play${compact ? ' compact' : ''} ${className}`}>
      <h3>{title}</h3>
      {!compact && <p className="how-overview">{r.overview}</p>}
      <ol>{r.steps.map((s, i) => <li key={i}>{rich(s)}</li>)}</ol>
    </section>
  )
}

/**
 * ms left on the server's pop-up card (intro = { id, key, msLeft } or null), ticking down
 * locally. Every component that waits on the card (the card itself, a buzzer) uses this.
 */
export function useIntroLeft(intro) {
  const key = intro?.key || null
  const end = useRef({ key: null, at: 0 })
  if (end.current.key !== key) end.current = { key, at: key ? Date.now() + (intro.msLeft || 0) : 0 }
  const left = key ? Math.max(0, end.current.at - Date.now()) : 0
  const [, tick] = useState(0)
  useEffect(() => {
    if (!left) return undefined
    const t = setInterval(() => tick(n => n + 1), 200)
    return () => clearInterval(t)
  }, [key, left > 0]) // eslint-disable-line
  return left
}

/**
 * The pop-up card for a mechanic the first time it comes up in a game. The server decides when
 * (and for how long, about 8 s): the card closes on every screen at the same moment, and the
 * players' buttons wait until it does. Phones can close it early with "Got it".
 */
export function MechanicPopup({ game, intro, mode = 'phone', accent, icon = null }) {
  const m = intro ? MECHANICS[game]?.[intro.id] : null
  const key = intro?.key
  const left = useIntroLeft(intro)
  const [closed, setClosed] = useState(null)
  const showing = !!(m && left && closed !== key)
  useEffect(() => { if (showing && mode === 'tv') sfx.card() }, [showing && key]) // eslint-disable-line
  if (!showing) return null
  return (
    <div className={`mech-pop ${mode}`} role="dialog" aria-modal={mode === 'phone'} aria-labelledby="mech-title" style={accent ? { '--mech': accent } : undefined}>
      <div className="mech-card">
        <div className="mech-eyebrow"><span>New: how this works</span><span className="mech-secs">{Math.ceil(left / 1000)}s</span></div>
        <div className="mech-head">
          {icon}
          <h2 id="mech-title" className="mech-title">{m.title}</h2>
        </div>
        <ul className="mech-lines">{m.lines.map((l, i) => <li key={i}>{rich(l)}</li>)}</ul>
        <Countdown key={key} ms={left} />
        {mode === 'phone' && <button className="btn gold block" onClick={() => setClosed(key)} autoFocus>Got it</button>}
      </div>
    </div>
  )
}

/** The bar that runs down while the card is up (its length is fixed when it first appears). */
function Countdown({ ms }) {
  const [total] = useState(ms)
  return <div className="mech-timer" style={{ '--ms': `${total}ms` }} aria-hidden="true" />
}
