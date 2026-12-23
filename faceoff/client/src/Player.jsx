import React, { useEffect, useRef, useState } from 'react'
import { socket, useRoomState, useConnected, hello, send, getIdentity, saveIdentity, clearIdentity, newPlayerId } from './socket.js'
import { useWakeLock } from './wakeLock.js'
import { Leaves, TitleMark, useToast, ackWith, ConfirmButton, factionOf, TeamIcon } from './components.jsx'
import { Gem, WildPair, GEMS } from './Gem.jsx'
import { HeroPicker } from '../../../shared/HeroPicker.jsx'
import { heroById } from '../../../shared/heroes.js'
import { HowToPlay, useIntroLeft } from '../../../shared/Explain.jsx'
import { Intro } from './Intro.jsx'

/** A plain /?code=FACE&name=Dom link just fills the join form. */
function prefillFromUrl() {
  try {
    const q = new URLSearchParams(window.location.search)
    const code = (q.get('code') || '').trim().toUpperCase()
    const name = (q.get('name') || '').trim().slice(0, 20)
    if (code || name) window.history.replaceState(null, '', window.location.pathname)
    return { code, name }
  } catch { return { code: '', name: '' } }
}

/** This room's players (to hide taken cards) and its code, polled while joining. Absent inside the hub. */
function useLoginRoster(active) {
  const [roster, setRoster] = useState({ code: '', players: [] })
  useEffect(() => {
    if (!active) return undefined
    let live = true
    const load = () => fetch('/api/roster', { cache: 'no-store' })
      .then(r => (r.ok ? r.json() : null))
      .then(j => { if (live && j && Array.isArray(j.players)) setRoster(j) })
      .catch(() => {})
    load()
    const t = setInterval(load, 3000)
    return () => { live = false; clearInterval(t) }
  }, [active])
  return roster
}

/** Phone controller. */
export default function Player() {
  const state = useRoomState()
  const connected = useConnected()
  const [toast, show] = useToast()
  const [prefill] = useState(prefillFromUrl)
  const [identity, setIdentity] = useState(() => getIdentity())
  const [joined, setJoined] = useState(false)
  const [joinError, setJoinError] = useState(null)
  const [kicked, setKicked] = useState(false)

  // (Re)join on every connect while we have an identity.
  useEffect(() => {
    if (!identity) return
    const doHello = () => {
      const msg = { role: 'player', code: identity.code, playerId: identity.playerId, name: identity.name }
      if (identity.heroId !== undefined) msg.heroId = identity.heroId
      hello(msg, res => {
        if (res?.error) { setJoined(false); setJoinError(res.error) }
        else { setJoined(true); setJoinError(null) }
      })
    }
    if (socket.connected) doHello()
    socket.on('connect', doHello)
    return () => socket.off('connect', doHello)
  }, [identity])

  useEffect(() => {
    const onKick = () => { clearIdentity(); setIdentity(null); setJoined(false); setKicked(true) }
    socket.on('kicked', onKick)
    return () => socket.off('kicked', onKick)
  }, [])

  const you = state?.role === 'player' ? state.you : null
  const inRoom = joined && !!you
  const roster = useLoginRoster(!inRoom)
  useWakeLock(inRoom)
  useBuzzOnCue(state, you)

  const act = (type, payload) => send(type, payload, ackWith(show))

  let body
  if (!inRoom) {
    body = (
      <Join
        title={state?.title}
        initial={identity || prefill}
        roster={roster}
        error={joinError}
        kicked={kicked}
        pending={!!identity && !joinError && !joined}
        onJoin={(name, code, heroId) => {
          const id = { playerId: identity?.playerId || newPlayerId(), name, code, heroId }
          saveIdentity(id)
          setKicked(false)
          setJoinError(null)
          setIdentity(id)
        }}
      />
    )
  } else if (state.phase === 'lobby') {
    body = <Waiting state={state} you={you} />
  } else if (state.phase === 'game' && state.game) {
    body = <InGame state={state} act={act} you={you} />
  } else {
    body = <EndView state={state} you={you} />
  }

  const seat = state?.game?.seats.find(s => s.id === you?.id)
  const youTeam = factionOf(state?.teams, you?.heroId)
  return (
    <>
      <Leaves count={6} />
      {!connected && <div className="conn-pill">Reconnecting…</div>}
      <div className="phone layer">
        {inRoom && (
          <div className="phone-head">
            <div className="who">
              {you.name}
              {youTeam && <span className="fo-you-hero" style={{ '--faction': youTeam.color || undefined }}><TeamIcon team={youTeam} />{heroById(you.heroId).name}</span>}
            </div>
            {seat && <div className="score" aria-label="Cards won">{seat.score}<span className="fo-score-lbl"> won</span></div>}
          </div>
        )}
        {body}
      </div>
      {inRoom && state.phase === 'game' && state.game && <Intro g={state.game} mode="phone" />}
      {toast}
    </>
  )
}

/** Buzz the phone when it's your turn or you're pulled into a face-off. */
function useBuzzOnCue(state, you) {
  const prev = useRef('')
  useEffect(() => {
    const g = state?.phase === 'game' ? state.game : null
    if (!g || !you) return
    const f = g.faceoff
    const mine = f && (f.a.id === you.id || f.b.id === you.id)
    const key = mine ? `f${f.id}` : g.turnPlayerId === you.id && !f ? `t${g.stats.flips}` : ''
    if (key && key !== prev.current) {
      try { navigator.vibrate?.(mine ? [120, 60, 120] : 80) } catch {}
    }
    prev.current = key
  }, [state, you])
}

function Join({ title, initial, roster, error, kicked, pending, onJoin }) {
  const [name, setName] = useState(initial?.name || '')
  const [code, setCode] = useState(initial?.code || '')
  const [heroId, setHeroId] = useState(initial?.heroId)
  // this server knows its own room code; save newcomers the typing
  useEffect(() => { if (!code && roster.code) setCode(roster.code) }, [roster.code]) // eslint-disable-line
  const taken = new Set(roster.players.filter(p => p.heroId && p.id !== initial?.playerId).map(p => p.heroId))
  const submit = e => {
    e.preventDefault()
    const n = name.trim()
    const c = code.trim().toUpperCase()
    if (!c || !n || heroId === undefined) return
    onJoin(n, c, heroId)
  }
  return (
    <div className="stack" style={{ marginTop: '4vh' }}>
      <TitleMark title={title} />
      <p className="muted" style={{ marginTop: 8 }}>Match gems, shout fast, steal cards. Doom is watching.</p>
      {kicked && <p className="err">The host removed you from the game. You can rejoin below.</p>}
      {error && <p className="err" role="alert">{error}</p>}
      <form className="stack" onSubmit={submit}>
        <div>
          <label className="lbl" htmlFor="code">Room code</label>
          <input id="code" className="field" value={code} onChange={e => setCode(e.target.value.toUpperCase())}
            autoCapitalize="characters" autoComplete="off" autoCorrect="off" spellCheck={false} maxLength={8}
            style={{ fontFamily: 'var(--display)', letterSpacing: '.12em', fontSize: '1.4rem' }} />
          <label className="lbl" htmlFor="name">Your name</label>
          <input id="name" className="field" value={name} onChange={e => setName(e.target.value)} maxLength={20} autoComplete="given-name" />
          <label className="lbl">Which character card did you get?</label>
          <HeroPicker taken={taken} value={heroId} onChange={setHeroId} />
        </div>
        <button className="btn gold block" type="submit" disabled={!name.trim() || !code.trim() || heroId === undefined || pending}>
          {pending ? 'Joining…' : heroId === undefined ? 'Pick your card to join' : 'Join game'}
        </button>
      </form>
    </div>
  )
}

function Waiting({ state, you }) {
  const pos = state.players.findIndex(p => p.id === you.id) + 1
  return (
    <div className="stack">
      <div className="panel stack">
        <h2 style={{ fontSize: '1.8rem' }}>You're in!</h2>
        <p>You're <b>#{pos}</b> in the turn order. Keep this screen open.</p>
      </div>
      <HowToPlay game="faceoff" />
      <p className="status" style={{ textAlign: 'center', margin: '0 auto' }}>Waiting for the game to start…</p>
    </div>
  )
}

function InGame({ state, act, you }) {
  const g = state.game
  const me = g.seats.find(s => s.id === you.id)
  const f = g.faceoff
  const mySide = f && (f.a.id === you.id ? f.a : f.b.id === you.id ? f.b : null)
  const theirSide = mySide && (mySide === f.a ? f.b : f.a)
  const myTurn = g.turnPlayerId === you.id
  const turnName = g.seats.find(s => s.id === g.turnPlayerId)?.name
  const wait = useIntroLeft(g.intro) // a pop-up card is up: flips and "they got me" wait for it
  const [picking, setPicking] = useState(false)
  const waitSecs = Math.ceil(wait / 1000)

  if (!me) return <p className="status">You'll get a seat in a moment…</p>

  if (mySide) {
    return (
      <div className="fo-phone-duel" style={{ '--gem-c': GEMS[mySide.symbol]?.color }}>
        <div className="fo-phone-duel-word">{f.chain > 1 ? `Cascade ×${f.chain}` : 'Face-off!'}</div>
        <p className="fo-vs-line">vs <b>{theirSide.name}</b></p>
        <div className="fo-mustbox">
          <span className="mono">You must name</span>
          <span className="fo-mustbox-cat">{mySide.mustName}</span>
        </div>
        <p className="muted fo-theirs">
          They need: <b>{theirSide.mustName}</b>
        </p>
        <ConfirmButton
          className="btn cran block fo-gotme"
          confirmLabel="Tap again: they got me"
          onConfirm={() => act('concede', { faceoffId: f.id })}
          disabled={g.paused || !!wait}
        >
          {wait ? `Get ready… ${waitSecs}s` : 'They got me'}
        </ConfirmButton>
      </div>
    )
  }

  let status
  if (g.paused) status = 'Paused. Hang tight.'
  else if (wait && myTurn && !f) status = <>Read the card… you flip in {waitSecs}s</>
  else if (f) status = <>Face-off: <b>{f.a.name}</b> vs <b>{f.b.name}</b>. Watch the TV!</>
  else if (myTurn) status = <b className="fo-yourturn">Your turn!</b>
  else if (g.free && g.deckCount === 0) status = <>Deck's out. Play any matches left!</>
  else status = <>Waiting for <b>{turnName}</b> to flip</>

  const canFlip = myTurn && !f && !g.paused && g.deckCount > 0 && !wait
  if (g.free && picking) {
    const others = g.seats.filter(s => s.id !== you.id && s.showing)
    return (
      <div className="stack fo-lost">
        <h2 style={{ fontSize: '1.8rem' }}>Who beat you?</h2>
        <p className="muted">They take your top card. Only tap this if your gems really matched.</p>
        {others.map(s => (
          <button key={s.id} className="btn ghost block fo-lost-pick" onClick={() => { act('concede', { winnerId: s.id }); setPicking(false) }}>
            <Gem symbol={s.showing.symbol} size={26} /> {s.name}
          </button>
        ))}
        <button className="btn block" onClick={() => setPicking(false)}>Never mind</button>
      </div>
    )
  }
  return (
    <div className="fo-phone-main">
      <div className="fo-mycard" style={me.showing ? { '--gem-c': GEMS[me.showing.symbol].color } : undefined}>
        <span className="mono muted">Your card</span>
        {me.showing ? (
          <>
            <Gem symbol={me.showing.symbol} size={84} />
            <span className="fo-mycard-cat">{me.showing.category}</span>
          </>
        ) : <span className="muted">No card yet</span>}
      </div>
      <p className="status" style={{ textAlign: 'center' }}>{status}</p>
      <div className="buzz-wrap">
        <button className={`buzz fo-flip${canFlip ? ' live' : ''}`} disabled={!canFlip} onClick={() => act('flip')}>
          Flip
        </button>
      </div>
      <div className="fo-phone-foot">
        <span>{g.deckCount} left in the deck</span>
        {g.wild && <span className="fo-phone-wild">Wild <WildPair symbols={g.wild.symbols} size={26} /></span>}
      </div>
      {g.free && me.showing && (
        <button className="btn cran block fo-gotme" disabled={g.paused} onClick={() => setPicking(true)}>They got me</button>
      )}
    </div>
  )
}

function EndView({ state, you }) {
  const st = state.standings || []
  const mine = st.find(s => s.id === you.id)
  const place = mine ? st.findIndex(x => x.score === mine.score) + 1 : null
  const top = st[0]?.score ?? 0
  const won = mine && mine.score === top && top > 0
  return (
    <div className="stack" style={{ textAlign: 'center', marginTop: '6vh' }}>
      <h2 style={{ fontSize: '2.6rem', color: won ? 'var(--gold)' : 'var(--cream)' }}>{won ? 'You win!' : 'Game over'}</h2>
      {mine && <p className="status" style={{ margin: '0 auto' }}>You finished #{place} with {mine.score} {mine.score === 1 ? 'card' : 'cards'}.</p>}
      <div className="fo-santa small">Santa Cup: +5 to the winner</div>
      <ol className="standings" style={{ minWidth: 0 }}>
        {st.map(s => (
          <li key={s.id}>
            <span className="place">{st.findIndex(x => x.score === s.score) + 1}</span>
            {s.name}{s.id === you.id && ' (you)'}
            <span className="pts">{s.score}</span>
          </li>
        ))}
      </ol>
    </div>
  )
}
