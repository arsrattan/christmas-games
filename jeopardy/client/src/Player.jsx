import React, { useEffect, useRef, useState } from 'react'
import { socket, useRoomState, useConnected, hello, send, getIdentity, saveIdentity, clearIdentity, newPlayerId } from './socket.js'
import { useWakeLock } from './wakeLock.js'
import { Leaves, TitleMark, TeamMark, Gauntlet, Gem, useToast, ackWith, teamStyle, findTeam } from './components.jsx'
import { HeroPicker, HeroBadge, useRoster } from '../../../shared/HeroPicker.jsx'
import { heroLabel } from '../../../shared/heroes.js'
import { HowToPlay, MechanicPopup, useIntroLeft } from '../../../shared/Explain.jsx'

/** Phone controller. */
export default function Player() {
  const state = useRoomState()
  const connected = useConnected()
  const [toast, show] = useToast()
  const [identity, setIdentity] = useState(() => getIdentity())
  const [joined, setJoined] = useState(false)
  const [joinError, setJoinError] = useState(null)
  const [kicked, setKicked] = useState(false)

  // (Re)join on every connect while we have an identity.
  useEffect(() => {
    if (!identity) return
    const doHello = () => {
      // heroId undefined (identity saved before the hero picker) is dropped by JSON: the server keeps its hero
      hello({ role: 'player', code: identity.code, playerId: identity.playerId, name: identity.name, heroId: identity.heroId }, res => {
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
  useWakeLock(inRoom)
  const roster = useRoster(!inRoom)
  const taken = roster.filter(p => p.heroId && p.id !== identity?.playerId).map(p => p.heroId)

  const act = (type, payload) => send(type, payload, ackWith(show))

  let body
  if (!inRoom) {
    body = (
      <Join
        title={state?.title}
        initial={identity}
        taken={taken}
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
  } else if (!you.teamId) {
    body = <TeamPicker state={state} act={act} you={you} />
  } else if (state.phase === 'lobby') {
    body = <TeamLobby state={state} act={act} you={you} />
  } else if (state.phase === 'game' && state.game) {
    body = <InGame state={state} act={act} you={you} />
  } else {
    body = <EndView state={state} you={you} />
  }

  return (
    <>
      <Leaves count={6} />
      {!connected && <div className="conn-pill">Reconnecting…</div>}
      <div className="phone layer">
        {inRoom && you.teamId && <PhoneHead state={state} you={you} />}
        {body}
      </div>
      {inRoom && state.phase === 'game' && state.game && (
        <MechanicPopup game="jeopardy" mode="phone" intro={state.game.intro}
          accent={state.game.intro?.id === 'stone' ? state.game.active?.stoneColor : undefined}
          icon={state.game.intro?.id === 'stone' && state.game.active ? <Gem color={state.game.active.stoneColor} size={40} /> : null} />
      )}
      {toast}
    </>
  )
}

function PhoneHead({ state, you }) {
  const team = findTeam(state, you.teamId)
  return (
    <div className="phone-head" style={teamStyle(team?.color)}>
      <TeamMark team={team} />
      <div>
        <div className="who">{you.name}{you.isLeader && ' 👑'}</div>
        {you.heroId && <div className="hero">{heroLabel(you.heroId)}</div>}
        <div className="tm">{team?.name}</div>
      </div>
      <div className="score" aria-label="Team score">{team?.score ?? 0}</div>
    </div>
  )
}

function Join({ title, initial, taken, error, kicked, pending, onJoin }) {
  const [name, setName] = useState(initial?.name || '')
  const [code, setCode] = useState(initial?.code || '')
  const [heroId, setHeroId] = useState(initial?.heroId) // undefined until a card (or "no card") is picked
  const submit = e => {
    e.preventDefault()
    const n = name.trim()
    const c = code.trim().toUpperCase()
    if (!c || !n || heroId === undefined) return
    onJoin(n, c, heroId)
  }
  return (
    <form className="stack" onSubmit={submit} style={{ marginTop: '6vh' }}>
      <TitleMark title={title} />
      <p className="muted" style={{ marginTop: 8 }}>Team Jeopardy. Win Infinity Stones. Save Christmas from Doom.</p>
      {kicked && <p className="err">The host removed you from the game. You can rejoin below.</p>}
      <div>
        <label className="lbl" htmlFor="code">Room code</label>
        <input id="code" className="field" value={code} onChange={e => setCode(e.target.value.toUpperCase())}
          autoCapitalize="characters" autoComplete="off" autoCorrect="off" spellCheck={false} maxLength={8}
          style={{ fontFamily: 'var(--display)', fontWeight: 900, letterSpacing: '.12em', fontSize: '1.4rem' }} />
        <label className="lbl" htmlFor="name">Your name</label>
        <input id="name" className="field" value={name} onChange={e => setName(e.target.value)} maxLength={20} autoComplete="given-name" />
        <label className="lbl">Which character card did you get?</label>
        <HeroPicker taken={taken} value={heroId} onChange={setHeroId} />
      </div>
      {error && <p className="err" role="alert">{error}</p>}
      <button className="btn gold block" type="submit" disabled={!name.trim() || !code.trim() || heroId === undefined || pending}>
        {pending ? 'Joining…' : 'Join game'}
      </button>
    </form>
  )
}

function TeamPicker({ state, act, you }) {
  const [name, setName] = useState('')
  const create = e => {
    e.preventDefault()
    const n = name.trim()
    if (!n) return
    act('create-team', { name: n })
    setName('')
  }
  return (
    <div className="stack">
      <h2 style={{ fontSize: '2rem' }}>Hi {you.name}, pick a team</h2>
      <p className="muted">Join your faction from your character card.</p>
      {state.teams.length === 0 && <p className="muted">No teams yet. Start the first one.</p>}
      {state.teams.map(t => (
        <button key={t.id} className="team-option" style={teamStyle(t.color)} onClick={() => act('join-team', { teamId: t.id })}>
          <TeamMark team={t} fallback={<span className="swatch" style={{ background: t.color }} />} />
          {t.name}
          <span className="count">{t.members.length} {t.members.length === 1 ? 'player' : 'players'}</span>
        </button>
      ))}
      <form className="panel stack" onSubmit={create}>
        <label className="lbl" htmlFor="tname" style={{ marginTop: 0 }}>Start a new team</label>
        <input id="tname" className="field" value={name} onChange={e => setName(e.target.value)} maxLength={24} placeholder="Team name" />
        <button className="btn block" type="submit" disabled={!name.trim()}>Create team</button>
        <p className="muted" style={{ fontSize: '.9rem' }}>The first person on a team leads it and picks the clues.</p>
      </form>
    </div>
  )
}

function TeamLobby({ state, act, you }) {
  const team = findTeam(state, you.teamId)
  if (!team) return null
  return (
    <div className="stack">
      <div className="panel" style={{ borderTop: `6px solid ${team.color}` }}>
        <h2 style={{ fontSize: '1.8rem', color: team.color }}>{team.name}</h2>
        <ul className="member-list">
          {team.members.map(m => (
            <li key={m.id} className={m.connected ? '' : 'offline'}>
              <span>{m.name}{m.id === you.id && ' (you)'}</span>
              {m.id === team.leaderId && <span className="crown" title="Team leader">👑</span>}
              <span className="spacer" />
              {you.isLeader && m.id !== you.id && (
                <button className="btn ghost small" onClick={() => act('make-leader', { playerId: m.id })}>Make leader</button>
              )}
            </li>
          ))}
        </ul>
      </div>
      {you.heroId && <HeroBadge heroId={you.heroId} showPower />}
      <p className="muted" style={{ textAlign: 'center' }}>
        {you.isLeader ? 'You lead this team: you choose the clues and place wagers.' : 'Your team leader picks the clues. Everyone can buzz.'}
      </p>
      <p className="status" style={{ textAlign: 'center', margin: '0 auto' }}>Waiting for the game to start…</p>
      <HowToPlay game="jeopardy" />
      <button className="btn ghost block" onClick={() => act('leave-team')}>Leave team</button>
    </div>
  )
}

function InGame({ state, act, you }) {
  const g = state.game
  const team = findTeam(state, you.teamId)
  const picking = g.pickingTeamId === you.teamId
  const leader = team?.members.find(m => m.id === team.leaderId)
  const canControl = picking && (you.isLeader || !leader || !leader.connected)
  const pickerTeam = findTeam(state, g.pickingTeamId)

  if (g.stage === 'board' && canControl) return <BoardPicker game={g} act={act} />
  if (g.stage === 'wager' && canControl) return <WagerInput game={g} act={act} team={team} />
  if (g.stage === 'stone') return <StoneVote state={state} act={act} you={you} picking={picking} pickerTeam={pickerTeam} />
  const myAnswer = (g.stage === 'answering' && g.buzzed?.playerId === you.id) || (g.stage === 'dd-clue' && picking)
  if (state.auto?.on && myAnswer) return <AnswerBox state={state} act={act} you={you} />
  return <BuzzPanel state={state} act={act} you={you} picking={picking} pickerTeam={pickerTeam} />
}

/** Seconds left until `deadline` (epoch ms), ticking. */
function useSecondsLeft(deadline) {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    if (!deadline) return undefined
    const t = setInterval(() => setNow(Date.now()), 250)
    return () => clearInterval(t)
  }, [deadline])
  return deadline ? Math.max(0, Math.ceil((deadline - now) / 1000)) : null
}

// Hidden for now: players type their answers. Flip to true to bring the mic button back.
const SHOW_SAY_IT = false
const Recognition = typeof window !== 'undefined' ? window.SpeechRecognition || window.webkitSpeechRecognition : null
// iPhones/iPads: the browser speech API only works in Safari with Siri & Dictation on, and fails
// instantly in Chrome or in-app browsers. The keyboard's own dictation mic always works, so use that.
const IS_IOS = typeof navigator !== 'undefined' && (/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1))
const MIC_ERRORS = {
  'not-allowed': 'Mic access is blocked for this site.',
  'service-not-allowed': "This browser won't do speech here.",
  'audio-capture': "Couldn't find a microphone.",
  network: 'Speech needs a connection to work.',
  'no-speech': "Didn't hear anything.",
}

/** Auto host: type your answer, or hold the mic and say it. */
function AnswerBox({ state, act, you }) {
  const g = state.game
  const a = g.active
  const mine = state.auto?.answer && state.auto.answer.playerId === you.id ? state.auto.answer : null
  const judging = mine?.status === 'judging'
  const [text, setText] = useState('')
  const [listening, setListening] = useState(false)
  const [micErr, setMicErr] = useState(null)
  const rec = useRef(null)
  const inputRef = useRef(null)
  const [hint, setHint] = useState(null)
  const secs = useSecondsLeft(state.auto?.deadline)
  useEffect(() => () => { try { rec.current?.abort() } catch {} }, [])

  const submit = t => {
    const v = String(t ?? text).trim()
    if (!v || judging) return
    act('answer', { text: v })
  }
  // Fall back to the keyboard's dictation mic: focus the box and say how.
  const dictate = why => {
    setListening(false)
    setMicErr(why || null)
    setHint('Tap the 🎤 on your keyboard and say your answer, then tap Submit.')
    try { inputRef.current?.focus() } catch {}
  }
  const listen = () => {
    if (!Recognition || IS_IOS) return dictate(null)
    try {
      const r = new Recognition()
      r.lang = navigator.language || 'en-US'
      r.interimResults = true
      r.maxAlternatives = 1
      let finalText = ''
      r.onresult = e => {
        let interim = ''
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const piece = e.results[i][0].transcript
          if (e.results[i].isFinal) finalText += piece
          else interim += piece
        }
        setText((finalText + interim).trim())
      }
      let failed = false
      r.onerror = e => { failed = true; dictate(MIC_ERRORS[e.error] || `Speech didn't work (${e.error || 'unknown error'}).`) }
      r.onend = () => {
        setListening(false)
        if (finalText.trim()) submit(finalText)
        else if (!failed) setMicErr("Didn't catch that. Tap Say it again, or type.")
      }
      rec.current = r
      setMicErr(null)
      setListening(true)
      r.start()
    } catch { dictate("Couldn't start the mic here.") }
  }

  return (
    <form className="stack" style={{ textAlign: 'center' }} onSubmit={e => { e.preventDefault(); submit() }}>
      <h2 style={{ fontSize: '2rem' }}>{g.stage === 'dd-clue' ? 'Daily Double: your team answers' : "You're up!"}</h2>
      {a && <p className="muted">{a.category} for {a.value}</p>}
      {a?.question && <p style={{ fontWeight: 800, fontSize: '1.1rem' }}>{a.question}</p>}
      {secs != null && !judging && <p className={`status${secs <= 5 ? ' big' : ''}`} style={{ margin: '0 auto' }}>{secs}s left</p>}
      <input id="answer" ref={inputRef} className="field" value={text} onChange={e => setText(e.target.value)} placeholder="Type your answer" maxLength={140}
        autoComplete="off" autoCorrect="off" spellCheck={false} disabled={judging} style={{ fontSize: '1.2rem' }} />
      <div className="row" style={{ gap: 10 }}>
        {SHOW_SAY_IT && (
          <button type="button" className={`btn ${listening ? 'cran' : 'ghost'}`} style={{ flex: 1 }} onClick={() => (listening ? rec.current?.stop() : listen())} disabled={judging}>
            {listening ? 'Listening… tap to stop' : '🎤 Say it'}
          </button>
        )}
        <button type="submit" className="btn gold" style={{ flex: 1 }} disabled={!text.trim() || judging}>
          {judging ? 'Judging…' : 'Submit'}
        </button>
      </div>
      {micErr && <p className="err">{micErr}</p>}
      {hint && <p className="status" style={{ margin: '0 auto' }}>{hint}</p>}
      <p className="muted" style={{ fontSize: '.85rem' }}>No need to say "What is". Spelling doesn't have to be perfect.</p>
    </form>
  )
}

function StoneVote({ state, act, you, picking, pickerTeam }) {
  const g = state.game
  const a = g.active
  return (
    <div className="stack" style={{ '--gem': a.stoneColor, textAlign: 'center' }}>
      <div style={{ display: 'flex', justifyContent: 'center' }}><Gem color={a.stoneColor} size={84} /></div>
      <h2 style={{ fontSize: '2.2rem', color: a.stoneColor }}>The {a.stone} Stone</h2>
      <p style={{ fontSize: '1.15rem', fontWeight: 800 }}>{a.prompt || a.question}</p>
      {picking ? (
        <p className="status big" style={{ margin: '0 auto' }}>Your team is on the spot. The room is voting on one of you…</p>
      ) : (
        <>
          <p className="muted">Vote for someone on {pickerTeam?.name}. You can change it until the GM closes the vote.</p>
          <div className="vote-list">
            {g.vote?.candidates.map(c => (
              <button key={c.id} className={`vote-btn${you.vote === c.id ? ' on' : ''}`} onClick={() => act('vote', { candidateId: c.id })}>
                {c.name}{you.vote === c.id && <span className="check">✓ your vote</span>}
              </button>
            ))}
          </div>
        </>
      )}
      {g.vote && <p className="muted mono" style={{ fontSize: '.8rem' }}>{g.vote.votedCount} of {g.vote.voterCount} votes in</p>}
    </div>
  )
}

function BoardPicker({ game, act }) {
  return (
    <div className="stack">
      <h2 style={{ fontSize: '1.8rem' }}>Your pick</h2>
      {game.board.map((c, ci) => (
        <div key={ci} className="pick-cat">
          <h3>{c.name}</h3>
          <div className="pick-vals">
            {c.clues.map((cl, i) => (
              <button key={i} className="btn gold" disabled={cl.done} onClick={() => act('select', { cat: ci, idx: i })}>
                {cl.value}
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}

function WagerInput({ game, act, team }) {
  const max = game.wagerMax ?? Math.max(team?.score ?? 0, 500)
  const [amount, setAmount] = useState(String(Math.min(max, Math.max(5, Math.floor(max / 2)))))
  const n = Math.round(Number(amount))
  const valid = Number.isFinite(n) && n >= 5 && n <= max
  return (
    <div className="stack" style={{ textAlign: 'center' }}>
      <h2 className="title-mark" style={{ fontSize: '3rem' }}>Daily Double!</h2>
      {game.active && <p className="muted">{game.active.category} for {game.active.value}</p>}
      <p>Only your team plays this one. How much will you wager?</p>
      <input className="field wager-amt" type="number" inputMode="numeric" min={5} max={max} value={amount} onChange={e => setAmount(e.target.value)} />
      <input type="range" min={5} max={max} step={5} value={valid ? n : 5} onChange={e => setAmount(e.target.value)} aria-label="Wager slider" style={{ width: '100%', accentColor: 'var(--pumpkin)' }} />
      <p className="muted">Between 5 and {max}</p>
      {game.wager != null && <p>Current wager: <b>{game.wager}</b></p>}
      <button className="btn gold block" disabled={!valid} onClick={() => act('wager', { amount: n })}>Lock in {valid ? n : ''}</button>
    </div>
  )
}

function BuzzPanel({ state, act, you, picking, pickerTeam }) {
  const g = state.game
  const locked = g.lockedTeamIds.includes(you.teamId)
  const sittingOut = g.sittingOutIds.includes(you.id)
  const wait = useIntroLeft(g.intro) // a pop-up card is up: buzzers wait for it
  const live = g.stage === 'buzz' && !locked && !sittingOut && !wait

  let status
  let big = false
  switch (g.stage) {
    case 'board':
      status = picking ? 'Your team leader is picking a clue.' : `${pickerTeam?.name || 'Another team'} is picking.`
      break
    case 'wager':
      status = picking ? 'Daily Double! Your leader is placing the wager.' : `Daily Double for ${pickerTeam?.name || 'another team'}.`
      break
    case 'dd-clue':
      big = picking
      status = picking ? 'Daily Double: your team answers out loud!' : `${pickerTeam?.name || 'Another team'} is answering the Daily Double.`
      break
    case 'clue':
      if (g.firstShot && picking) { status = 'First shot! Talk it over, then say your answer out loud (or pass).'; big = true }
      else if (sittingOut) status = 'You sit this one out — it’s about you!'
      else if (g.firstShot) status = `${pickerTeam?.name || 'The picking team'} answers first. If they miss, buzz in!`
      else status = locked ? 'Your team is locked out.' : 'Get ready… buzzers open in a moment.'
      break
    case 'buzz': {
      const r = g.lastResult
      const missed = r?.firstShot && r.teamId === you.teamId
      if (sittingOut) status = 'You sit this one out — it’s about you!'
      else if (missed) status = r.passed ? 'Your team passed. The others can buzz now.' : 'Not quite. The others can buzz now.'
      else if (locked) status = 'Your team is locked out.'
      else if (wait) status = `Read the card… buzzers open in ${Math.ceil(wait / 1000)}s`
      else { status = r?.firstShot ? `${pickerTeam?.name || 'They'} ${r.passed ? 'passed' : 'missed'}. Buzz in!` : 'Buzz in!'; big = true }
      break
    }
    case 'answering':
      if (g.buzzed?.playerId === you.id) { status = 'You’re up! Say your answer out loud.'; big = true }
      else status = `${g.buzzed?.name || 'Someone'} is answering.`
      break
    case 'reveal': {
      const r = g.lastResult
      if (r && !r.nobody && r.teamId === you.teamId) status = r.correct ? 'Your team got it!' : 'Not this time.'
      else status = 'Answer’s on the TV.'
      break
    }
    default: status = ''
  }

  const buzz = () => {
    if (!live) return
    if (navigator.vibrate) navigator.vibrate(60)
    act('buzz')
  }

  return (
    <div className="buzz-wrap">
      {g.active && g.stage !== 'board' && (
        <p className="muted">{g.active.category} for {g.active.dailyDouble ? (g.wager ?? 'a wager') : g.active.value}</p>
      )}
      <button className={`buzz${live ? ' live' : ''}`} disabled={!live} onPointerDown={buzz} onKeyDown={e => (e.key === 'Enter' || e.key === ' ') && buzz()}>
        Buzz
      </button>
      <p className={`status${big ? ' big' : ''}`} aria-live="polite">{status}</p>
    </div>
  )
}

function EndView({ state, you }) {
  const ranked = [...state.teams].sort((a, b) => b.score - a.score)
  const place = ranked.findIndex(t => t.id === you.teamId) + 1
  const top = ranked[0]
  const won = top && ranked.find(t => t.id === you.teamId)?.score === top.score
  return (
    <div className="stack" style={{ textAlign: 'center', marginTop: '6vh' }}>
      <h2 className="title-mark" style={{ fontSize: '2.8rem' }}>{won ? 'Your team wins!' : 'Game over'}</h2>
      {place > 0 && <p className="status" style={{ margin: '0 auto' }}>You finished #{place} of {ranked.length}.</p>}
      <p className="muted">Final standings are on the TV. {state.title || 'Merry Doomsday'}!</p>
      {state.stones.some(s => s.holder) && (
        <div className="panel stack" style={{ textAlign: 'left' }}>
          <h3>Stones for Civil War</h3>
          <Gauntlet stones={state.stones.filter(s => s.holder)} />
        </div>
      )}
    </div>
  )
}
