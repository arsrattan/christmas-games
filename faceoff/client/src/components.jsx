import React, { useEffect, useMemo, useRef, useState } from 'react'

// Shared UI bits, copied from jeopardy/client/src/components.jsx (snow, toasts, two-tap buttons).

export function TitleMark({ stacked = true, as: Tag = 'h1', className = '' }) {
  return (
    <Tag className={`title-mark ${className}`} aria-label="Multiverse Face-Off">
      {stacked ? <>Multiverse<span className="line2">Face-Off</span></> : <>Multiverse <span className="accent">Face-Off</span></>}
    </Tag>
  )
}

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
