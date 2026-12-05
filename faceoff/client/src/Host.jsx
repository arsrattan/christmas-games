import React, { useEffect, useRef, useState } from 'react'
import { useRoomState, useHello, useConnected } from './socket.js'
import { sfx, useSoundToggle } from './sound.js'
import { Leaves, TitleMark, factionOf, TeamIcon } from './components.jsx'
import { Gem } from './Gem.jsx'
import { heroById } from '../../../shared/heroes.js'
import { HowToPlay } from '../../../shared/Explain.jsx'
import { Intro } from './Intro.jsx'
import { Table } from './Table.jsx'
import { useFitBox } from '../../../shared/fit.js'

/** "Spider-Man" in faction color, with the faction icon if there is one. */
function HeroTag({ teams, heroId, className = 'fo-hero-tag', lead = '', as: Tag = 'span' }) {
  const h = heroById(heroId)
  if (!h) return null
  const t = factionOf(teams, heroId)
  return <Tag className={className} style={{ color: t?.color || undefined }}>{lead}<TeamIcon team={t} />{h.name}</Tag>
}

/** TV view: public info only. */
export default function Host() {
  const state = useRoomState()
  const connected = useConnected()
  const [soundOn, toggleSound] = useSoundToggle()
  useHello(() => ({ role: 'host' }), [])
  useGameSounds(state)
  const mainRef = useRef(null)
  useFitBox(mainRef)

  if (!state) {
    return (
      <div className="host"><Leaves /><div className="layer center-screen"><TitleMark /><p className="muted">Doom is shuffling the multiverse…</p></div></div>
    )
  }

  const { phase } = state
  const g = state.game
  return (
    <div className={`host fo-host phase-${phase}`}>
      <div className="lights" aria-hidden="true" />
      <Leaves count={phase === 'end' ? 36 : 12} burst={phase === 'end'} />
      {!connected && <div className="conn-pill">Reconnecting…</div>}
      <header className="host-top layer">
        {phase !== 'lobby' && <TitleMark title={state.title} stacked={false} />}
        <div className="host-code">
          {phase !== 'lobby' && <>Join at {joinUrl()} with code <b>{state.code}</b></>}
        </div>
        <button className="sound-btn" onClick={toggleSound} aria-label={soundOn ? 'Mute sound' : 'Turn sound on'} title={soundOn ? 'Mute' : 'Sound on'}>
          {soundOn ? '🔊' : '🔇'}
        </button>
      </header>
      <main className="host-main layer fit-box" ref={mainRef}>
        {phase === 'lobby' && <Lobby state={state} />}
        {phase === 'game' && g && <Table state={state} />}
        {phase === 'end' && <End state={state} />}
      </main>
      {phase === 'game' && g?.faceoff && <FaceoffSplash key={g.faceoff.id} f={g.faceoff} wild={g.wild} teams={state.teams} />}
      {phase === 'game' && g?.paused && <div className="fo-paused layer">Paused</div>}
      {phase === 'game' && g && <Intro g={g} />}
    </div>
  )
}

const joinUrl = () => window.location.origin.replace(/^https?:\/\//, '')

/** SFX on flips, wilds, face-offs (rising with the cascade), results and the end. */
function useGameSounds(state) {
  const prev = useRef(null)
  useEffect(() => {
    if (!state) return
    const g = state.game
    const now = {
      phase: state.phase,
      flips: g?.stats.flips ?? 0,
      wilds: g?.stats.wildsFlipped ?? 0,
      faceoffId: g?.faceoff?.id ?? null,
      result: g?.lastResult ? JSON.stringify(g.lastResult) : null,
    }
    const was = prev.current
    prev.current = now
    if (!was) return
    if (now.phase === 'end' && was.phase !== 'end') return sfx.win()
    if (now.phase !== 'game') return
    if (now.faceoffId && now.faceoffId !== was.faceoffId) return sfx.faceoff(g.faceoff.chain)
    if (now.result && now.result !== was.result) return g.lastResult.winnerId ? sfx.won() : sfx.meh()
    if (now.wilds > was.wilds) return sfx.wild()
    if (now.flips > was.flips) return sfx.flip()
  }, [state])
}

function Lobby({ state }) {
  return (
    <div className="lobby">
      <div>
        <TitleMark title={state.title} />
        <div className="lobby-join">
          <p className="muted">Grab your phone and go to</p>
          <p className="url">{joinUrl()}</p>
          <p className="muted" style={{ marginTop: '2vh' }}>Room code</p>
          <span className="code">{state.code}</span>
        </div>
      </div>
      <div className="stack fo-lobby-right">
        <HowToPlay game="faceoff" className="fo-how" />
        {state.players.length === 0 ? (
          <p className="empty-note">Nobody's here yet. Join on your phone.</p>
        ) : (
          <>
            <p className="muted">{state.players.length} {state.players.length === 1 ? 'player' : 'players'}, in turn order:</p>
            <ol className="fo-lobby-players">
              {state.players.map(p => (
                <li key={p.id} className={p.connected ? '' : 'offline'}>
                  {p.name}<HeroTag teams={state.teams} heroId={p.heroId} lead=" " />
                </li>
              ))}
            </ol>
          </>
        )}
      </div>
    </div>
  )
}


function FaceoffSplash({ f, wild, teams }) {
  const cascade = f.chain > 1
  return (
    <div className={`fo-splash layer${cascade ? ' cascade' : ''}`} role="alert" style={{ '--chain': Math.min(f.chain, 6) }}>
      <div className="fo-splash-word">
        {cascade ? <>Cascade <span className="fo-x">×{f.chain}</span></> : 'Face-off!'}
      </div>
      {wild && f.a.symbol !== f.b.symbol && <div className="fo-splash-wild mono">wild match</div>}
      <div className="fo-duel">
        <Side side={f.a} teams={teams} />
        <div className="fo-vs">vs</div>
        <Side side={f.b} teams={teams} />
      </div>
      <p className="fo-splash-hint">First to shout a valid answer wins. GM decides.</p>
    </div>
  )
}

function Side({ side, teams }) {
  return (
    <div className="fo-side">
      <div className="fo-side-name">{side.name}</div>
      <HeroTag teams={teams} heroId={side.heroId} className="fo-side-hero" as="div" />
      <Gem symbol={side.symbol} size="3.2em" className="fo-side-gem" />
      <div className="fo-must">must name</div>
      <div className="fo-must-cat">{side.mustName}</div>
    </div>
  )
}

function End({ state }) {
  const st = state.standings || []
  const top = st[0]?.score ?? 0
  const winners = st.filter(s => s.score === top && top > 0)
  return (
    <div className="end-screen fo-end">
      <p className="mono muted">Final standings</p>
      <div className="winner-name">{winners.length ? winners.map(w => w.name).join(' & ') : 'Nobody'}</div>
      <div className="fo-santa">Santa Cup: +5 to the winner</div>
      <ol className={`standings fo-standings${st.length > 8 ? ' two-col' : ''}`}>
        {st.map((s, i) => (
          <li key={s.id}>
            <span className="place">{st.findIndex(x => x.score === s.score) + 1}</span>
            {s.name}<HeroTag teams={state.teams} heroId={s.heroId} />
            <span className="pts">{s.score}</span>
          </li>
        ))}
      </ol>
    </div>
  )
}
