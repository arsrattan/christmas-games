import React, { useEffect, useMemo, useRef, useState } from 'react'

/** Inline style that hands a team color to CSS as --team. */
export const teamStyle = color => (color ? { '--team': color } : undefined)

export function TitleMark({ stacked = true, as: Tag = 'h1', className = '' }) {
  return (
    <Tag className={`title-mark ${className}`} aria-label="Merry Doomsday">
      {stacked ? <>Merry<span className="line2">Doomsday</span></> : <>Merry <span className="accent">Doomsday</span></>}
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

/** Persistent team scoreboard (TV strip). */
export function ScoreStrip({ teams, game }) {
  if (!teams?.length) return null
  const locked = new Set(game?.lockedTeamIds || [])
  return (
    <div className="scorestrip">
      {teams.map(t => {
        const picker = game && game.pickingTeamId === t.id
        return (
          <span key={t.id} className={`chip${picker ? ' picker' : ''}${locked.has(t.id) ? ' locked' : ''}`} style={teamStyle(t.color)}>
            <span className="dot" />
            {t.name}
            <span className="pts">{t.score}</span>
          </span>
        )
      })}
    </div>
  )
}

export const findTeam = (state, id) => state?.teams?.find(t => t.id === id) || null

/** Signed score string: +200 / −100. */
export const signed = n => (n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : '±0')

/** The six Infinity Stones and who holds them. `compact` = one row of gems for the TV footer. */
export function Gauntlet({ stones, compact = false, highlight = null }) {
  if (!stones?.length) return null
  if (compact) {
    return (
      <div className="gauntlet compact" aria-label="Infinity Stones">
        {stones.map(s => (
          <span key={s.stone} className={`gem-chip${s.holder ? ' held' : ''}`} style={{ '--gem': s.color }} title={s.holder ? `${s.stone}: ${s.holder.name}` : `${s.stone}: unclaimed`}>
            <Gem color={s.color} dim={!s.holder} size={18} />
            {s.holder ? s.holder.name : s.stone}
          </span>
        ))}
      </div>
    )
  }
  return (
    <div className="gauntlet">
      {stones.map(s => (
        <div key={s.stone} className={`gem-row${s.holder ? ' held' : ''}${highlight === s.stone ? ' hot' : ''}`} style={{ '--gem': s.color }}>
          <Gem color={s.color} dim={!s.holder} size={34} />
          <div className="gem-text">
            <div className="gem-name">{s.stone} Stone{s.holder && <span className="gem-holder"> · {s.holder.name}</span>}</div>
            <div className="gem-power">{s.power}</div>
          </div>
        </div>
      ))}
    </div>
  )
}

/** A faceted gem drawn in SVG. */
export function Gem({ color, size = 28, dim = false }) {
  return (
    <svg className={`gem${dim ? ' dim' : ''}`} width={size} height={size} viewBox="0 0 40 40" aria-hidden="true">
      <defs>
        <radialGradient id={`g${color.slice(1)}`} cx="38%" cy="30%" r="75%">
          <stop offset="0%" stopColor="#fff" stopOpacity=".9" />
          <stop offset="35%" stopColor={color} />
          <stop offset="100%" stopColor={color} stopOpacity=".55" />
        </radialGradient>
      </defs>
      <polygon points="20,2 36,14 30,36 10,36 4,14" fill={`url(#g${color.slice(1)})`} stroke={color} strokeWidth="1.5" />
      <polygon points="20,2 26,14 20,36 14,14" fill="#fff" opacity=".18" />
      <line x1="4" y1="14" x2="36" y2="14" stroke="#fff" strokeOpacity=".35" />
    </svg>
  )
}
