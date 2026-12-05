import React from 'react'
import { useHubState, useHello, useConnected, send } from './hub.js'
import { GameView, TeamIcon, Tonight, teamOf, useGameTheme } from './bits.jsx'
import { useToast, ackWith, ConfirmButton } from '../../../jeopardy/client/src/components.jsx'
import { heroLabel } from '../../../shared/heroes.js'

/** GM: launch the night's games; between games, manage the guest list. */
export default function HubGM() {
  const state = useHubState()
  const connected = useConnected()
  const [toast, show] = useToast()
  useHello(() => ({ role: 'gm' }), [])
  const act = (type, payload) => send(type, payload, ackWith(show))
  useGameTheme(state?.activeGame)

  if (!state) return <div className="gm"><p className="muted">Connecting…</p></div>
  const active = state.games.find(g => g.id === state.activeGame)

  return (
    <div className="party-gm-wrap">
      <header className="party-gmbar">
        {!connected && <span className="party-gmbar-conn">Reconnecting…</span>}
        {active ? (
          <>
            <span className="party-gmbar-now"><span className="mono">Playing</span> {active.title}</span>
            <span className="spacer" />
            <MusicControl state={state} act={act} />
            <ConfirmButton className="btn ghost small" onConfirm={() => act('lobby')} confirmLabel="Tap again: everyone back to the lobby">
              ← Party lobby
            </ConfirmButton>
          </>
        ) : (
          <>
            <span className="party-gmbar-now"><span className="mono">Party lobby</span> {state.players.length} here · code <b>{state.code}</b></span>
            <span className="spacer" />
            <MusicControl state={state} act={act} />
            {state.games.map(g => (
              <button key={g.id} className={`btn small ${g.status === 'finished' ? 'ghost' : 'gold'}`} onClick={() => act('launch', { game: g.id })}>
                ▶ {g.title}
              </button>
            ))}
          </>
        )}
      </header>
      {active ? <GameView game={active.id} view="gm" /> : <Lobby state={state} act={act} />}
      {toast}
    </div>
  )
}

/** Background music on the TV: on/off and volume (what plays comes from the config). */
function MusicControl({ state, act }) {
  const m = state.music
  if (!m) return null
  const scene = state.activeGame || 'lobby'
  const has = (m.scenes?.[scene] || []).length > 0
  const vol = Math.round((m.volume ?? 0.4) * 10)
  const set = v => act('music', { volume: Math.max(0, Math.min(10, v)) / 10 })
  return (
    <span className="party-music" title={has ? 'Background music on the TV' : 'No music set for this screen (music: in the config)'}>
      <button className={`btn small ${m.on && has ? 'sage' : 'ghost'}`} onClick={() => act('music', { on: !m.on })} disabled={!has}>
        ♪ {m.on && has ? 'On' : 'Off'}
      </button>
      {m.on && has && (
        <>
          <button className="btn ghost small" onClick={() => set(vol - 1)} disabled={vol <= 0} aria-label="Quieter">−</button>
          <span className="party-music-vol" aria-label={`Volume ${vol} of 10`}>{vol}</span>
          <button className="btn ghost small" onClick={() => set(vol + 1)} disabled={vol >= 10} aria-label="Louder">+</button>
        </>
      )}
    </span>
  )
}

function Lobby({ state, act }) {
  return (
    <div className="gm">
      {state.warnings?.length > 0 && (
        <div className="panel party-warn">
          <b>party.config.yaml</b>
          <ul>{state.warnings.map(w => <li key={w}>{w}</li>)}</ul>
        </div>
      )}
      <div className="gm-cols">
        <div className="panel stack">
          <h2>Guests ({state.players.length})</h2>
          {state.players.length === 0 && <p className="muted">Nobody yet. Phones go to the TV's address and type the room code.</p>}
          <ul className="party-guests">
            {state.players.map(p => {
              const team = teamOf(state, p.heroId)
              return (
                <li key={p.id} className={`party-guest${p.connected ? '' : ' offline'}`}>
                  {team ? <TeamIcon team={team} /> : <span className="swatch" style={{ background: 'var(--walnut)' }} />}
                  <span className="party-guest-name">{p.name}</span>
                  <span className="muted party-guest-card">{p.heroId ? heroLabel(p.heroId) : 'no card'}</span>
                  {p.heroId && <ConfirmButton onConfirm={() => act('clear-hero', { playerId: p.id })} confirmLabel="Clear card?">card ✕</ConfirmButton>}
                  <ConfirmButton onConfirm={() => act('kick', { playerId: p.id })} confirmLabel="Remove?">✕</ConfirmButton>
                </li>
              )
            })}
          </ul>
        </div>
        <div className="stack">
          <div className="panel stack">
            <h2>Tonight</h2>
            <Tonight state={state} />
            <p className="muted party-hint">
              Launch a game and every TV and phone switches to it, already signed in. Start it from the game's own
              controls, then tap <b>← Party lobby</b> when it's over.
            </p>
          </div>
          <div className="panel stack">
            <h2>Teams</h2>
            <div className="party-team-list">
              {state.teams.map(t => (
                <span key={t.name} className="party-team-pill" style={{ '--team': t.color }}>
                  <TeamIcon team={t} /> {t.name}: {state.players.filter(p => p.team === t.name).length}
                </span>
              ))}
            </div>
            <p className="muted party-hint">Names, icons and the room code come from <code>party.config.yaml</code> or env vars (Railway's Variables). Change them and restart the server.</p>
          </div>
          <ConfirmButton className="btn ghost small" onConfirm={() => act('reset-night')} confirmLabel="Tap again: sign EVERYONE out">
            Reset the night (sign everyone out)
          </ConfirmButton>
        </div>
      </div>
    </div>
  )
}
