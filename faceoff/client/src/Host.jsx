import React, { useEffect, useRef, useState } from 'react'
import { useRoomState, useHello, useConnected } from './socket.js'
import { sfx, useSoundToggle } from './sound.js'
import { Leaves, TitleMark, factionOf, TeamIcon } from './components.jsx'
import { Gem, WildPair, GEMS } from './Gem.jsx'
import { heroById } from '../../../shared/heroes.js'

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
      <main className="host-main layer">
        {phase === 'lobby' && <Lobby state={state} />}
        {phase === 'game' && g && <Table state={state} />}
        {phase === 'end' && <End state={state} />}
      </main>
      {phase === 'game' && g?.faceoff && <FaceoffSplash key={g.faceoff.id} f={g.faceoff} wild={g.wild} teams={state.teams} />}
      {phase === 'game' && g?.paused && <div className="fo-paused layer">Paused</div>}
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
        <HowToPlay />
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

function HowToPlay() {
  return (
    <div className="panel fo-how">
      <h3>How to play</h3>
      <ol>
        <li>On your turn, tap <b>Flip</b>. Your new card shows on the TV.</li>
        <li>Same gem as someone else? <b>Face-off!</b> Shout an example of <b>their</b> category before they name one of yours.</li>
        <li>Winner takes the loser's card. The loser's next card can start another face-off.</li>
        <li>A <b>wild</b> makes two different gems match. Most cards when the deck runs out wins.</li>
      </ol>
    </div>
  )
}

/** Up to 15 seats, sized so the whole table fits a 16:9 TV with no scrolling. */
function gridFor(n) {
  if (n <= 3) return { cols: Math.max(n, 1), rows: 1 }
  if (n <= 4) return { cols: 2, rows: 2 }
  if (n <= 6) return { cols: 3, rows: 2 }
  if (n <= 8) return { cols: 4, rows: 2 }
  if (n <= 12) return { cols: 4, rows: 3 }
  if (n <= 15) return { cols: 5, rows: 3 }
  if (n <= 20) return { cols: 5, rows: 4 }
  return { cols: 6, rows: Math.ceil(n / 6) }
}

function Table({ state }) {
  const g = state.game
  const turn = g.seats.find(s => s.id === g.turnPlayerId)
  const { cols, rows } = gridFor(g.seats.length)
  const inFaceoff = new Set(g.faceoff ? [g.faceoff.a.id, g.faceoff.b.id] : [])
  const leader = Math.max(0, ...g.seats.map(s => s.score))
  return (
    <div className="fo-table">
      <div className="fo-center">
        <div className="fo-turn">
          <span className="mono">Up next</span>
          <b>{turn ? turn.name : '—'}</b>
        </div>
        <LastResult g={g} />
        <div className="fo-deck">
          <span className="mono">Deck</span>
          <b>{g.deckCount}</b>
        </div>
        <div className={`fo-wild${g.wild ? ' on' : ''}`}>
          <span className="mono">Wild</span>
          {g.wild ? <WildPair key={g.wild.id} symbols={g.wild.symbols} size="1.9em" /> : <span className="muted">none yet</span>}
        </div>
      </div>
      <div className="fo-grid" style={{ '--cols': cols, '--rows': rows }}>
        {g.seats.map(s => (
          <SeatCard key={s.id} s={s} team={factionOf(state.teams, s.heroId)} turn={s.id === g.turnPlayerId} hot={inFaceoff.has(s.id)} leader={s.score > 0 && s.score === leader} flipN={g.lastFlip?.playerId === s.id ? g.lastFlip.n : 0} />
        ))}
      </div>
    </div>
  )
}

function SeatCard({ s, team, turn, hot, leader, flipN }) {
  return (
    <div className={`fo-seat${turn ? ' turn' : ''}${hot ? ' hot' : ''}${s.connected ? '' : ' offline'}`} style={s.showing ? { '--gem-c': GEMS[s.showing.symbol].color } : undefined}>
      <div className="fo-seat-in" key={`${s.showing?.id ?? 'none'}-${flipN}`}>
        <div className="fo-seat-head">
          {team?.icon
            ? <span title={heroById(s.heroId).name} style={{ display: 'contents' }}><TeamIcon team={team} /></span>
            : team?.color && <span className="fo-fdot" style={{ background: team.color }} title={heroById(s.heroId).name} />}
          <span className="fo-name">{s.name}{leader && <span className="fo-crown" title="Leading"> ★</span>}</span>
          <span className="fo-won" title="Cards won">{s.score}</span>
        </div>
        {s.showing ? (
          <div className="fo-card">
            <Gem symbol={s.showing.symbol} size="2.3em" />
            <span className="fo-cat">{s.showing.category}</span>
          </div>
        ) : (
          <div className="fo-card empty"><span className="muted">{turn ? 'flipping…' : 'no card'}</span></div>
        )}
      </div>
    </div>
  )
}

/** "Dom took A Christmas movie" for a few seconds after each result. */
function LastResult({ g }) {
  const r = g.lastResult
  const [visible, setVisible] = useState(false)
  const key = r ? JSON.stringify(r) : ''
  useEffect(() => {
    if (!r) { setVisible(false); return undefined }
    setVisible(true)
    const t = setTimeout(() => setVisible(false), 4500)
    return () => clearTimeout(t)
  }, [key]) // eslint-disable-line
  if (!r || !visible) return <div className="fo-result" />
  const name = id => g.seats.find(s => s.id === id)?.name || '?'
  let text
  if (r.winnerId) text = <><b>{name(r.winnerId)}</b> beats {name(r.loserId)}</>
  else if (r.skipped) text = <>Face-off skipped</>
  else if (r.undone) text = <>Last result undone</>
  return <div className="fo-result show" key={key}>{text}</div>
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
