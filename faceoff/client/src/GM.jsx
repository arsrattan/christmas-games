import React from 'react'
import { useRoomState, useHello, useConnected, send } from './socket.js'
import { TitleMark, useToast, ackWith, ConfirmButton } from './components.jsx'
import { Gem, WildPair } from './Gem.jsx'
import { heroById } from '../../../shared/heroes.js'

/** Game-master console: judges face-offs. Built to be used one-handed on a phone. */
export default function GM() {
  const state = useRoomState()
  const connected = useConnected()
  const [toast, show] = useToast()
  useHello(() => ({ role: 'gm' }), [], show)
  const act = (type, payload) => send(type, payload, ackWith(show))

  if (!state) return <div className="gm"><p className="muted">Connecting…</p></div>

  return (
    <div className="gm fo-gm">
      {!connected && <div className="conn-pill">Reconnecting…</div>}
      <header className="gm-head">
        <TitleMark stacked={false} as="h1" />
        <span className="tag">GM, room {state.code}</span>
      </header>

      {state.phase === 'lobby' && <Lobby state={state} act={act} />}
      {state.phase === 'game' && state.game && <Running state={state} act={act} />}
      {state.phase === 'end' && <Ended state={state} act={act} />}
      {toast}
    </div>
  )
}

function Lobby({ state, act }) {
  const c = state.cards || {}
  const n = state.players.length
  return (
    <div className="stack">
      <div className="panel stack">
        <h2>Players ({n})</h2>
        {n === 0 && <p className="muted">Nobody yet. Phones join at the main URL with code <b>{state.code}</b>.</p>}
        <ol className="fo-gm-list">
          {state.players.map(p => (
            <li key={p.id} className={p.connected ? '' : 'offline'}>
              <span>{p.name}</span>
              {heroById(p.heroId) && <span className="fo-gm-hero">{heroById(p.heroId).name}</span>}
              <span className="spacer" />
              {p.heroId && <ConfirmButton onConfirm={() => act('clear-hero', { playerId: p.id })} confirmLabel="Clear card?">card ✕</ConfirmButton>}
              <ConfirmButton onConfirm={() => act('kick', { playerId: p.id })} confirmLabel="Kick?">✕</ConfirmButton>
            </li>
          ))}
        </ol>
        <button className="btn gold block fo-big" disabled={n < 2} onClick={() => act('start-game')}>
          {n < 2 ? 'Need 2+ players' : `Start game (${n} players)`}
        </button>
      </div>
      <RosterPanel state={state} act={act} />
      <div className="panel stack">
        <h2>Cards</h2>
        <p><b>{c.count ?? 0}</b> categories + <b>{c.wilds}</b> wilds, from <b>{c.source === 'sheet' ? 'the Google Sheet' : 'the CSV file'}</b>.</p>
        {c.error && <p className="err">{c.error}</p>}
        <div className="row"><button className="btn ghost small" onClick={() => act('reload-cards')}>Reload cards</button></div>
      </div>
    </div>
  )
}

function RosterPanel({ state, act }) {
  const r = state.roster || {}
  if (!r.enabled) {
    return <div className="panel"><h2>Tonight's roster</h2><p className="muted">Not linked to Jeopardy (set <code>ROSTER_URL</code>), so phones type a name and pick their card here.</p></div>
  }
  const ago = r.updatedAt ? Math.max(0, Math.round((Date.now() - r.updatedAt) / 1000)) : null
  return (
    <div className="panel stack">
      <h2>Tonight's roster</h2>
      <p><b>{r.count}</b> people from Jeopardy{ago != null && <span className="muted"> (checked {ago}s ago)</span>}. They join with one tap on their name.</p>
      {r.error && <p className="err">{r.error}</p>}
      <div className="row"><button className="btn ghost small" onClick={() => act('refresh-roster')}>Refresh roster</button></div>
    </div>
  )
}

function Running({ state, act }) {
  const g = state.game
  const f = g.faceoff
  const turn = g.seats.find(s => s.id === g.turnPlayerId)
  return (
    <>
      <div className="panel fo-gm-status">
        <div className="row">
          <span className="stage-tag">{g.paused ? 'Paused' : f ? (f.chain > 1 ? `Cascade ×${f.chain}` : 'Face-off') : 'Flipping'}</span>
          <span><b>{g.deckCount}</b> left</span>
          {g.wild && <span className="fo-gm-wild">Wild <WildPair symbols={g.wild.symbols} size={22} /></span>}
        </div>
        {!f && <p className="fo-gm-turn">Waiting for <b>{turn?.name}</b>{turn && !turn.connected && <span className="err"> (offline)</span>} to flip</p>}
      </div>

      <Scores state={state} act={act} />

      <details className="panel fo-extras">
        <summary>More controls</summary>
        <div className="stack" style={{ marginTop: 12 }}>
          {g.paused
            ? <button className="btn sage block" onClick={() => act('resume')}>Resume game</button>
            : <button className="btn ghost block" onClick={() => act('pause')}>Pause game</button>}
          <ConfirmButton className="btn cran block" onConfirm={() => act('end-game')} confirmLabel="Tap again: end game now">End game now</ConfirmButton>
          <ConfirmButton className="btn ghost block" onConfirm={() => act('reset')} confirmLabel="Tap again: back to lobby (game is lost)">Reset to lobby</ConfirmButton>
        </div>
      </details>

      {f ? (
        <div className="fo-gm-duel">
          <p className="muted fo-gm-q">Who answered first?</p>
          {[f.a, f.b].map(side => (
            <button key={side.id} className="btn sage block fo-winner" onClick={() => act('resolve', { winnerId: side.id, faceoffId: f.id })}>
              <span className="fo-winner-name"><Gem symbol={side.symbol} size={26} /> {side.name} wins</span>
              <span className="fo-winner-sub">had to name: {side.mustName}</span>
            </button>
          ))}
          <div className="row fo-gm-row">
            <button className="btn ghost small" onClick={() => act('skip', { faceoffId: f.id })}>Skip face-off</button>
            <span className="spacer" />
            <button className="btn ghost small" disabled={!g.canUndo} onClick={() => act('undo')}>↶ Undo last result</button>
          </div>
        </div>
      ) : (
        <div className="fo-gm-duel">
          <button className="btn gold block fo-big" disabled={g.paused || !g.deckCount} onClick={() => act('flip-for')}>
            Flip for {turn?.name || '…'}
          </button>
          <div className="row fo-gm-row">
            <span className="muted">Use if their phone is dead.</span>
            <span className="spacer" />
            <button className="btn ghost small" disabled={!g.canUndo} onClick={() => act('undo')}>↶ Undo last result</button>
          </div>
        </div>
      )}
    </>
  )
}

function Scores({ state, act }) {
  const g = state.game
  return (
    <div className="panel">
      <h2>Players</h2>
      <ol className="fo-gm-list">
        {g.seats.map(s => (
          <li key={s.id} className={s.connected ? '' : 'offline'}>
            <span className={s.id === g.turnPlayerId ? 'fo-gm-up' : ''}>{s.name}</span>
            {s.showing && <Gem symbol={s.showing.symbol} size={18} />}
            <span className="spacer" />
            <span className="fo-gm-pts">{s.score}</span>
            <button className="btn ghost small" aria-label={`${s.name} minus one`} onClick={() => act('adjust', { playerId: s.id, delta: -1 })}>−1</button>
            <button className="btn ghost small" aria-label={`${s.name} plus one`} onClick={() => act('adjust', { playerId: s.id, delta: 1 })}>+1</button>
            <ConfirmButton onConfirm={() => act('kick', { playerId: s.id })} confirmLabel="Kick?">✕</ConfirmButton>
          </li>
        ))}
      </ol>
    </div>
  )
}

function Ended({ state, act }) {
  const g = state.game
  const st = state.standings || []
  return (
    <div className="stack">
      <div className="panel stack">
        <h2>Game over</h2>
        <p className="muted">The TV shows the final standings. Winner gets +5 toward the Santa Cup.</p>
        <ol className="standings" style={{ minWidth: 0 }}>
          {st.map(s => (
            <li key={s.id}><span className="place">{st.findIndex(x => x.score === s.score) + 1}</span>{s.name}<span className="pts">{s.score}</span></li>
          ))}
        </ol>
        {g?.canUndo && <button className="btn ghost small" onClick={() => act('undo')}>↶ Undo the last result (reopens the game)</button>}
        <ConfirmButton className="btn block" onConfirm={() => act('reset')} confirmLabel="Tap again: back to lobby">Back to lobby (same players)</ConfirmButton>
      </div>
      {g && <Scores state={state} act={act} />}
    </div>
  )
}
