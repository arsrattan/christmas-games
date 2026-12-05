import React, { useRef } from 'react'
import { useHubState, useHello, useConnected, joinUrl } from './hub.js'
import { GameView, PartyTitle, TeamIcon, Tonight, useTeamGroups, useLaunchSplash, Splash, useGameTheme } from './bits.jsx'
import { Leaves } from '../../../jeopardy/client/src/components.jsx'
import { heroLabel } from '../../../shared/heroes.js'
import { useFitBox } from '../../../shared/fit.js'
import '../../../shared/explain.css'
import { useMusic } from '../../../shared/music.js'
import { useSoundToggle } from '../../../shared/audio.js'
import { sfx } from '../../../shared/sfx.js'

/** The TV: the party lobby between games, the launched game's TV view during one. */
export default function HubHost() {
  const state = useHubState()
  const connected = useConnected()
  useHello(() => ({ role: 'host' }), [])
  const splash = useLaunchSplash(state)
  useGameTheme(state?.activeGame)
  useMusic(state?.music, state?.activeGame || 'lobby')

  if (!state) {
    return <div className="host"><Leaves /><div className="layer clue-screen"><p className="muted">Warming up…</p></div></div>
  }
  if (splash) return <Splash title={splash} />
  if (state.activeGame) return <GameView game={state.activeGame} view="host" />
  return <Lobby state={state} connected={connected} />
}

function Lobby({ state, connected }) {
  const groups = useTeamGroups(state)
  const n = state.players.length
  const mainRef = useRef(null)
  useFitBox(mainRef)
  const [soundOn, toggleSound] = useSoundToggle(() => sfx.hello())
  return (
    <div className="host party-host">
      <div className="lights" aria-hidden="true" />
      <Leaves count={14} />
      {!connected && <div className="conn-pill">Reconnecting…</div>}
      <button className="sound-btn party-sound" onClick={toggleSound} aria-label={soundOn ? 'Mute sound' : 'Turn sound on'} title={soundOn ? 'Mute' : 'Sound and music on'}>
        {soundOn ? '🔊' : '🔇'}
      </button>
      <main className="party-lobby layer fit-box" ref={mainRef}>
        <section className="party-left">
          <PartyTitle title={state.title} />
          <div className="lobby-join">
            <p className="muted">Grab your phone and go to</p>
            <p className="url">{joinUrl()}</p>
            <p className="muted" style={{ marginTop: '2vh' }}>Room code</p>
            <span className="code">{state.code}</span>
          </div>
          <h2 className="party-h">Tonight</h2>
          <Tonight state={state} />
        </section>
        <section className="party-right">
          <p className="party-count">
            {n === 0 ? 'Nobody here yet. Join on your phone with your name and your character card.' : `${n} ${n === 1 ? 'guest' : 'guests'} here`}
          </p>
          <div className={`party-teams${groups.length > 3 ? ' four' : ''}`}>
            {groups.map(({ team, players }) => (
              <div key={team?.name || 'none'} className="team-card party-team" style={{ '--team': team?.color || 'var(--walnut)' }}>
                <h3>{team && <TeamIcon team={team} />}{team ? team.name : 'No card yet'}</h3>
                <ul>
                  {players.map(p => (
                    <li key={p.id} className={p.connected ? '' : 'offline'}>
                      {p.name}{p.heroId && <span className="hero-tag">{heroLabel(p.heroId)}</span>}
                    </li>
                  ))}
                  {players.length === 0 && <li className="muted party-empty">Nobody yet</li>}
                </ul>
              </div>
            ))}
          </div>
        </section>
      </main>
    </div>
  )
}
