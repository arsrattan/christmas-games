import React, { lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import jeopardyCss from '../../../jeopardy/client/src/theme.css?inline'
import faceoffCss from '../../../faceoff/client/src/theme.css?inline'
import { heroById } from '../../../shared/heroes.js'
import { TeamImg } from '../../../shared/TeamImg.jsx'

// Each game's views load only when that game is launched (so its socket connects only then).
const VIEWS = {
  jeopardy: {
    host: lazy(() => import('../../../jeopardy/client/src/Host.jsx')),
    gm: lazy(() => import('../../../jeopardy/client/src/GM.jsx')),
    player: lazy(() => import('../../../jeopardy/client/src/Player.jsx')),
  },
  faceoff: {
    host: lazy(() => import('../../../faceoff/client/src/Host.jsx')),
    gm: lazy(() => import('../../../faceoff/client/src/GM.jsx')),
    player: lazy(() => import('../../../faceoff/client/src/Player.jsx')),
  },
}

// Both themes are built on the same base, and Face-Off's carries its own copy of it, so loading
// both at once lets one game's rules restyle the other. Only the game on screen gets its theme;
// the party lobby uses Jeopardy's.
const THEMES = { jeopardy: jeopardyCss, faceoff: faceoffCss }
export function setGameTheme(game) {
  let el = document.getElementById('game-theme')
  if (!el) {
    el = document.createElement('style')
    el.id = 'game-theme'
    document.head.prepend(el) // before the hub's stylesheet, so party.css wins ties
  }
  const css = THEMES[game] || THEMES.jeopardy
  if (el.textContent !== css) el.textContent = css
}
export function useGameTheme(game) {
  useLayoutEffect(() => setGameTheme(game), [game])
}

export function GameView({ game, view }) {
  useGameTheme(game)
  const View = VIEWS[game]?.[view]
  if (!View) return null
  return (
    <Suspense fallback={<div className="party-loading">Loading…</div>}>
      <View key={game} />
    </Suspense>
  )
}

/** Party title: all words but the last on line 1, the last on line 2. */
export function PartyTitle({ title, stacked = true, as: Tag = 'h1', className = '' }) {
  const words = String(title || '').trim().split(/\s+/)
  const last = words.pop() || ''
  const first = words.join(' ')
  return (
    <Tag className={`title-mark ${className}`} aria-label={title}>
      {stacked ? <>{first}<span className="line2">{last}</span></> : <>{first} <span className="accent">{last}</span></>}
    </Tag>
  )
}

/** A team's icon from party.config.yaml, or a colored dot. */
export function TeamIcon({ team, size }) {
  if (!team) return null
  const style = size ? { width: size, height: size } : undefined
  if (team.icon) return <TeamImg team={team} style={style} />
  return <span className="swatch" style={{ background: team.color, ...style }} />
}

export const teamOf = (state, heroId) => {
  const h = heroById(heroId)
  return h ? state.teams.find(t => t.name === h.faction) || null : null
}

/** Group players by team (config order), then the no-card / no-team guests. */
export function useTeamGroups(state) {
  return useMemo(() => {
    if (!state) return []
    const groups = state.teams.map(t => ({ team: t, players: state.players.filter(p => p.team === t.name) }))
    const rest = state.players.filter(p => !p.team)
    if (rest.length) groups.push({ team: null, players: rest })
    return groups
  }, [state])
}

const STATUS = { 'not-started': 'Not played yet', 'in-progress': 'In progress', finished: 'Finished' }

/** Tonight's games with where each one stands. */
export function Tonight({ state, compact = false }) {
  let nextMarked = false
  return (
    <ol className={`tonight${compact ? ' compact' : ''}`}>
      {state.games.map((g, i) => {
        const next = !nextMarked && g.status === 'not-started'
        if (next) nextMarked = true
        return (
          <li key={g.id} className={`tonight-game ${g.status}${state.activeGame === g.id ? ' on' : ''}`}>
            <span className="tonight-n">{i + 1}</span>
            <span className="tonight-body">
              <span className="tonight-title">{g.title}</span>
              <span className="tonight-status">
                {state.activeGame === g.id ? 'Playing now' : g.headline || (next ? 'Up next' : STATUS[g.status])}
              </span>
            </span>
          </li>
        )
      })}
    </ol>
  )
}

/** Full-screen "Up next" card for a couple of seconds whenever the GM launches a game. */
export function useLaunchSplash(state) {
  const prev = useRef(undefined)
  const [splash, setSplash] = useState(null)
  useEffect(() => {
    if (!state) return undefined
    const was = prev.current
    prev.current = state.activeGame
    // first state after (re)connecting: no splash; and none for returns to the lobby
    if (was === undefined || was === state.activeGame || !state.activeGame) return undefined
    const g = state.games.find(x => x.id === state.activeGame)
    setSplash(g ? g.title : null)
    const t = setTimeout(() => setSplash(null), 2600)
    return () => clearTimeout(t)
  }, [state?.activeGame]) // eslint-disable-line
  return splash
}

export function Splash({ title }) {
  return (
    <div className="party-splash" role="status">
      <div className="party-splash-inner">
        <div className="mono">Up next</div>
        <div className="party-splash-title">
          {String(title).split(/\s+/).map((w, i) => <span key={i} className="party-nobreak">{w} </span>)}
        </div>
      </div>
    </div>
  )
}
