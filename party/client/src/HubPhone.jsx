import React, { useEffect, useState } from 'react'
import { socket, useHubState, useConnected, hello, send, getIdentity, saveIdentity, clearIdentity, writeGameIdentity, newPlayerId } from './hub.js'
import { GameView, PartyTitle, TeamIcon, Tonight, teamOf, useLaunchSplash, Splash, useGameTheme } from './bits.jsx'
import { HeroPicker, HeroBadge } from '../../../shared/HeroPicker.jsx'
import { Leaves, useToast, ConfirmButton } from '../../../jeopardy/client/src/components.jsx'
import { useWakeLock } from '../../../jeopardy/client/src/wakeLock.js'
import { HowToPlay } from '../../../shared/Explain.jsx'

/** Phones: register once (name + character card), wait in the party lobby, play whatever's launched. */
export default function HubPhone() {
  const state = useHubState()
  const connected = useConnected()
  const [identity, setIdentity] = useState(() => getIdentity())
  const [editing, setEditing] = useState(false)
  const [toast, show] = useToast()
  const splash = useLaunchSplash(state)
  useGameTheme(state?.activeGame)
  const registered = !!(identity && state?.you)
  useWakeLock(registered)

  // (Re)connect: announce ourselves; the server takes back a login it lost if it can.
  useEffect(() => {
    const go = () => {
      const id = getIdentity()
      hello(id ? { role: 'player', playerId: id.playerId, name: id.name, heroId: id.heroId ?? null } : { role: 'player' }, res => {
        if (res?.error === 'gone') { clearIdentity(); setIdentity(null); show('Please sign in again') }
      })
    }
    if (socket.connected) go()
    socket.on('connect', go)
    const onKick = () => { clearIdentity(); setIdentity(null); setEditing(false); show('The GM removed you. Sign in again if that was a mistake.') }
    socket.on('kicked', onKick)
    return () => { socket.off('connect', go); socket.off('kicked', onKick) }
  }, []) // eslint-disable-line

  // keep the local copy in step with the server's (the GM can rename or clear a card)
  useEffect(() => {
    const you = state?.you
    if (!you || !identity) return
    if (you.name !== identity.name || (you.heroId ?? null) !== (identity.heroId ?? null)) {
      const next = { ...identity, name: you.name, heroId: you.heroId ?? null }
      saveIdentity(next)
      setIdentity(next)
    }
  }, [state?.you?.name, state?.you?.heroId]) // eslint-disable-line

  if (!state) return <div className="phone"><Leaves count={6} /><div className="layer party-wait"><p className="muted">Connecting…</p></div>{toast}</div>

  if (registered && state.activeGame) {
    if (splash) return <Splash title={splash} />
    return <InGame key={state.activeGame} game={state.activeGame} identity={identity} code={state.code} />
  }

  if (!registered || editing) {
    return (
      <Register
        state={state}
        identity={identity}
        editing={editing && registered}
        onCancel={() => setEditing(false)}
        onDone={id => { saveIdentity(id); setIdentity(id); setEditing(false) }}
        toast={toast}
        show={show}
        connected={connected}
      />
    )
  }

  return <Waiting state={state} onEdit={() => setEditing(true)} onLeave={() => send('leave', {}, res => {
    if (res?.error) return show(res.error)
    clearIdentity(); setIdentity(null)
  })} toast={toast} connected={connected} />
}

/** Writes this phone's login into the game's own storage before its phone view mounts. */
function InGame({ game, identity, code }) {
  const [ready] = useState(() => { writeGameIdentity(game, identity, code); return true })
  return ready ? <GameView game={game} view="player" /> : null
}

function Register({ state, identity, editing, onCancel, onDone, toast, show, connected }) {
  const params = new URLSearchParams(window.location.search)
  const [code, setCode] = useState(() => (identity?.code || params.get('code') || '').toUpperCase())
  const [name, setName] = useState(identity?.name || '')
  const [heroId, setHeroId] = useState(editing ? (identity?.heroId ?? null) : undefined)
  const [busy, setBusy] = useState(false)
  const playerId = identity?.playerId
  const taken = state.players.filter(p => p.id !== playerId && p.heroId).map(p => p.heroId)

  const submit = e => {
    e.preventDefault()
    if (!name.trim()) return show('Type your name')
    if (heroId === undefined) return show('Pick your character card (or "I didn\'t get a card")')
    const id = { playerId: playerId || newPlayerId(), name: name.trim(), heroId, code: (editing ? state.code : code).trim().toUpperCase() }
    setBusy(true)
    hello({ role: 'player', register: true, ...id }, res => {
      setBusy(false)
      if (res?.error) return show(res.error)
      onDone(id)
    })
  }

  return (
    <div className="phone">
      <Leaves count={6} />
      {!connected && <div className="conn-pill">Reconnecting…</div>}
      <form className="layer stack party-register" onSubmit={submit}>
        <PartyTitle title={state.title} />
        <p className="muted">{editing ? 'Fix your name or card.' : 'Sign in once for the whole night.'}</p>
        {!editing && (
          <>
            <label className="lbl" htmlFor="code">Room code (it's on the TV)</label>
            <input id="code" className="field party-code-field" value={code} onChange={e => setCode(e.target.value.toUpperCase())} autoCapitalize="characters" autoComplete="off" maxLength={8} inputMode="text" />
          </>
        )}
        <label className="lbl" htmlFor="name">Your name</label>
        <input id="name" className="field" value={name} onChange={e => setName(e.target.value)} maxLength={20} autoComplete="given-name" />
        <label className="lbl">Which character card did you get?</label>
        <HeroPicker taken={taken} value={heroId} onChange={setHeroId} />
        {heroId && <HeroBadge heroId={heroId} showPower />}
        <button className="btn block" disabled={busy}>{editing ? 'Save' : 'Join the party'}</button>
        {editing && <button type="button" className="btn ghost block" onClick={onCancel}>Cancel</button>}
      </form>
      {toast}
    </div>
  )
}

function Waiting({ state, onEdit, onLeave, toast, connected }) {
  const you = state.you
  const team = teamOf(state, you.heroId)
  const next = state.games.find(g => g.status === 'not-started')
  return (
    <div className="phone">
      <Leaves count={6} />
      {!connected && <div className="conn-pill">Reconnecting…</div>}
      <div className="layer stack party-waiting">
        <div className="phone-head party-you" style={{ '--team': team?.color || 'var(--walnut)' }}>
          <div>
            <div className="party-you-name">{you.name}</div>
            {team ? <div className="party-you-team"><TeamIcon team={team} />{team.name}</div> : <div className="muted">No card</div>}
          </div>
        </div>
        {you.heroId && <HeroBadge heroId={you.heroId} showPower />}
        <div className="panel party-next">
          <p className="party-next-line">You're in. Watch the TV: the GM will start the {state.games.some(g => g.status !== 'not-started') ? 'next' : 'first'} game.</p>
          <Tonight state={state} compact />
        </div>
        {next && <HowToPlay game={next.id} title={`How to play: ${next.title}`} />}
        <div className="row party-edit">
          <button className="btn ghost small" onClick={onEdit}>Change name or card</button>
          <span className="spacer" />
          <ConfirmButton onConfirm={onLeave} confirmLabel="Tap again to sign out">That's not me</ConfirmButton>
        </div>
      </div>
      {toast}
    </div>
  )
}
