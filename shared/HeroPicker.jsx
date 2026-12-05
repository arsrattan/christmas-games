import React, { useEffect, useState } from 'react'
import { HEROES, FACTIONS, heroById } from './heroes.js'
import './hero-picker.css'

// Shared by every party app's phone join screen (Jeopardy, Face-Off). Styling uses each app's
// theme tokens (--display, --bark, --gold, …), which both themes define.

/**
 * Pick the character card you were dealt. Heroes someone else already claimed are hidden.
 * value: heroId | null (no card) | undefined (nothing chosen yet). onChange(heroId | null).
 */
export function HeroPicker({ taken, value, onChange }) {
  const takenSet = taken instanceof Set ? taken : new Set(taken || [])
  const open = HEROES.filter(h => !takenSet.has(h.id) || h.id === value)
  return (
    <div className="hero-picker">
      <div className="hero-grid" role="radiogroup" aria-label="Your character card">
        {open.map(h => (
          <button
            key={h.id}
            type="button"
            role="radio"
            aria-checked={value === h.id}
            className={`hero-opt${value === h.id ? ' on' : ''}`}
            style={{ '--faction': FACTIONS[h.faction] }}
            onClick={() => onChange(h.id)}
          >
            <span className="hero-name">{h.name}</span>
            <span className="hero-meta">{h.faction}</span>
          </button>
        ))}
      </div>
      {open.length === 0 && <p className="hero-none">Every card has been claimed.</p>}
      <button type="button" className={`hero-nocard${value === null ? ' on' : ''}`} aria-pressed={value === null} onClick={() => onChange(null)}>
        I didn't get a card
      </button>
    </div>
  )
}

/** "Spider-Man · Avengers · Team Democrat" summary of a picked card. */
export function HeroBadge({ heroId, showPower = false }) {
  const h = heroById(heroId)
  if (!h) return null
  return (
    <div className="hero-badge" style={{ '--faction': FACTIONS[h.faction] }}>
      <div className="hero-badge-name">{h.name}</div>
      <div className="hero-badge-meta">{h.faction} · Team {h.side}</div>
      {showPower && <div className="hero-badge-power"><b>{h.power}:</b> {h.powerText}</div>}
    </div>
  )
}

/**
 * Poll this server's GET /api/roster ({ players: [{ id, name, heroId, ... }] }) while `active`.
 * Returns the roster array (empty until loaded; never throws).
 */
export function useRoster(active, everyMs = 3000) {
  const [roster, setRoster] = useState([])
  useEffect(() => {
    if (!active) return undefined
    let live = true
    const load = () => fetch('/api/roster', { cache: 'no-store' })
      .then(r => (r.ok ? r.json() : null))
      .then(j => { if (live && j && Array.isArray(j.players)) setRoster(j.players) })
      .catch(() => {})
    load()
    const t = setInterval(load, everyMs)
    return () => { live = false; clearInterval(t) }
  }, [active, everyMs])
  return roster
}
