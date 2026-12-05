import { TeamImg } from '../../../shared/TeamImg.jsx'
import React, { useEffect, useMemo, useRef, useState } from 'react'
import { heroById, FACTIONS } from '../../../shared/heroes.js'

// Shared UI bits, copied from jeopardy/client/src/components.jsx (snow, toasts, two-tap buttons).

/** The title. `title` (from state) splits as: all words but the last, then the last word. */
export function TitleMark({ title, stacked = true, as: Tag = 'h1', className = '' }) {
  const words = String(title || '').trim().split(/\s+/).filter(Boolean)
  const [first, last] = words.length ? [words.slice(0, -1).join(' '), words.at(-1)] : ['Multiverse', 'Face-Off']
  return (
    <Tag className={`title-mark ${className}`} aria-label={words.length ? words.join(' ') : 'Multiverse Face-Off'}>
      {stacked ? <>{first}<span className="line2">{last}</span></> : <>{first}{first && ' '}<span className="accent">{last}</span></>}
    </Tag>
  )
}

/** A hero's faction as configured in state.teams: { name, color, icon }, or null for no card. */
export function factionOf(teams, heroId) {
  const h = heroById(heroId)
  if (!h) return null
  const t = (teams || []).find(x => x.name === h.faction)
  return { name: h.faction, color: t?.color || FACTIONS[h.faction] || null, icon: t?.icon || null }
}

/** The faction's icon, if the hub configured one. */
export const TeamIcon = ({ team }) => (team?.icon ? <TeamImg team={team} className="team-icon fo-team-icon" /> : null)

const LEAF_GLYPHS = ['❄', '✦', '❅', '·', '❆']

/** Ambient falling snow. `burst` = more and brighter (winner celebration). Hidden under reduced motion via CSS. */
export function Leaves({ count = 10, burst = false }) {
  const leaves = useMemo(() => Array.from({ length: count }, (_, i) => ({
    left: Math.random() * 100,
    delay: -Math.random() * 20,
    dur: (burst ? 6 : 14) + Math.random() * (burst ? 5 : 12),
    size: (burst ? 26 : 20) + Math.random() * 22,
    glyph: LEAF_GLYPHS[i % LEAF_GLYPHS.length],
  })), [count, burst])
  return (
    <div className={`leaves${burst ? ' burst' : ''}`} aria-hidden="true">
      {leaves.map((l, i) => (
        <span key={i} className="leaf" style={{ left: `${l.left}%`, animationDelay: `${l.delay}s`, animationDuration: `${l.dur}s`, fontSize: l.size }}>
          {l.glyph}
        </span>
      ))}
    </div>
  )
}

/** Toast messages: const [toast, show] = useToast(); show('msg') / show('msg', 'ok'). */
export function useToast() {
  const [toast, setToast] = useState(null)
  const timer = useRef(null)
  const show = (msg, kind = 'err') => {
    clearTimeout(timer.current)
    setToast({ msg, kind })
    timer.current = setTimeout(() => setToast(null), 3200)
  }
  useEffect(() => () => clearTimeout(timer.current), [])
  const node = toast ? <div className={`toast ${toast.kind === 'ok' ? 'ok' : ''}`} role="status">{toast.msg}</div> : null
  return [node, show]
}

/** Ack handler factory: toasts any {error} from the server. */
export const ackWith = show => res => { if (res?.error) show(res.error) }

/** A button that needs a second tap within 3s to fire — no browser confirm dialogs. */
export function ConfirmButton({ onConfirm, children, confirmLabel = 'Tap again to confirm', className = 'btn ghost small', ...rest }) {
  const [armed, setArmed] = useState(false)
  const t = useRef(null)
  useEffect(() => () => clearTimeout(t.current), [])
  const click = () => {
    if (armed) { clearTimeout(t.current); setArmed(false); onConfirm() }
    else { setArmed(true); t.current = setTimeout(() => setArmed(false), 3000) }
  }
  return (
    <button type="button" className={`${className}${armed ? ' armed' : ''}`} onClick={click} {...rest}>
      {armed ? confirmLabel : children}
    </button>
  )
}
