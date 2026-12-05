import React, { Fragment, useEffect, useRef, useState } from 'react'
import { RULES, MECHANICS } from './rules.js'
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

const TV_MS = 11000
const seenKey = k => `explained:${k}`
const dismissed = k => { try { return sessionStorage.getItem(seenKey(k)) === '1' } catch { return false } }
const dismiss = k => { try { sessionStorage.setItem(seenKey(k), '1') } catch { /* private mode */ } }

/**
 * The pop-up card for a mechanic the first time it comes up. `intro` is the server's
 * { id, key } (null when nothing is being introduced).
 *  - tv: shows for ~11 s, with a bar that runs down, then gets out of the way.
 *  - phone: stays until "Got it" (once per device per game).
 */
export function MechanicPopup({ game, intro, mode = 'phone', accent, icon = null }) {
  const m = intro ? MECHANICS[game]?.[intro.id] : null
  const key = intro?.key
  const [open, setOpen] = useState(false)
  const shownFor = useRef(null)

  useEffect(() => {
    if (!m || !key) { setOpen(false); return undefined }
    if (mode === 'phone') { setOpen(!dismissed(key)); return undefined }
    if (shownFor.current === key) return undefined
    shownFor.current = key
    setOpen(true)
    const t = setTimeout(() => setOpen(false), TV_MS)
    return () => clearTimeout(t)
  }, [key, mode]) // eslint-disable-line

  if (!m || !open) return null
  const close = () => { dismiss(key); setOpen(false) }
  return (
    <div className={`mech-pop ${mode}`} role="dialog" aria-modal={mode === 'phone'} aria-labelledby="mech-title" style={accent ? { '--mech': accent } : undefined}>
      <div className="mech-card">
        <div className="mech-eyebrow">New: how this works</div>
        <div className="mech-head">
          {icon}
          <h2 id="mech-title" className="mech-title">{m.title}</h2>
        </div>
        <ul className="mech-lines">{m.lines.map((l, i) => <li key={i}>{rich(l)}</li>)}</ul>
        {mode === 'phone'
          ? <button className="btn gold block" onClick={close} autoFocus>Got it</button>
          : <div className="mech-timer" style={{ '--ms': `${TV_MS}ms` }} aria-hidden="true" />}
      </div>
    </div>
  )
}
