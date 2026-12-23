import React, { useEffect, useRef, useState } from 'react'
import { useRoomState, useHello, useConnected } from './socket.js'
import { sfx, useSoundToggle } from './sound.js'
import { playClip, stopClip } from '../../../shared/music.js'
import { Leaves, TitleMark, TeamMark, ScoreStrip, Gauntlet, Gem, teamStyle, findTeam, signed } from './components.jsx'
import { FestivePhoto } from './photos.jsx'
import { heroLabel } from '../../../shared/heroes.js'
import { HowToPlay, MechanicPopup, useIntroLeft } from '../../../shared/Explain.jsx'
import { useFitBox } from '../../../shared/fit.js'

/** TV view — public info only. */
export default function Host() {
  const state = useRoomState()
  const connected = useConnected()
  const [soundOn, toggleSound] = useSoundToggle()
  useHello(() => ({ role: 'host' }), [])
  useStageSounds(state)
  useReadAloud(state, soundOn)
  useTuneClip(state?.phase === 'game' ? state.game : null)
  const mainRef = useRef(null)
  useFitBox(mainRef)

  if (!state) {
    return (
      <div className="host"><Leaves /><div className="layer clue-screen"><TitleMark /><p className="muted">Doom is warming up the war room…</p></div></div>
    )
  }

  const { phase } = state
  return (
    <div className="host">
      <div className="lights" aria-hidden="true" />
      <Leaves count={phase === 'end' ? 36 : 14} burst={phase === 'end'} />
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
        {phase === 'game' && state.game && <Game state={state} />}
        {phase === 'end' && <End state={state} />}
      </main>
      <footer className="layer host-foot">
        {phase !== 'end' && <ScoreStrip teams={state.teams} game={state.game} />}
        {phase === 'game' && <Gauntlet stones={state.stones} compact />}
      </footer>
      {phase === 'game' && <Intro game={state.game} />}
    </div>
  )
}

/** The pop-up card the first time a mechanic (first shot, stones, ...) comes up. */
function Intro({ game }) {
  const a = game?.active
  const stone = game?.intro?.id === 'stone' && a?.stoneColor
  return (
    <MechanicPopup game="jeopardy" mode="tv" intro={game?.intro}
      accent={stone ? a.stoneColor : undefined}
      icon={stone ? <Gem color={a.stoneColor} size={56} /> : null} />
  )
}

const joinUrl = () => window.location.origin.replace(/^https?:\/\//, '')

/** Play SFX on stage / phase transitions. */
/** Name That Tune: the TV plays the clue's song clip when it opens; the GM can replay or stop it. */
function useTuneClip(g) {
  const a = g?.active
  const key = a?.audio && g.tune ? `${a.cat}:${a.idx}:${g.tune.n}` : null
  useEffect(() => {
    if (!key) { stopClip(); return }
    if (g.tune.cmd === 'play') playClip(a.audio)
    else stopClip()
  }, [key]) // eslint-disable-line
  useEffect(() => () => stopClip(), [])
}

/** Auto host with readAloud on: the TV reads each new clue aloud (needs sound on). */
function useReadAloud(state, soundOn) {
  const last = useRef('')
  useEffect(() => {
    const g = state?.phase === 'game' ? state.game : null
    const a = g?.active
    if (!state?.auto?.readAloud || !soundOn || !a || g.stage !== 'clue' || !a.question || !window.speechSynthesis) return
    const key = `${a.cat}:${a.idx}`
    if (last.current === key) return
    last.current = key
    try {
      window.speechSynthesis.cancel()
      const u = new SpeechSynthesisUtterance(`${a.category}, for ${a.value}. ${a.question}`)
      u.rate = 0.95
      window.speechSynthesis.speak(u)
    } catch {}
  }, [state, soundOn])
}

/** Auto host strip under the clue: countdown and the answer being judged. */
function AutoStrip({ state }) {
  const auto = state.auto
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    if (!auto?.deadline) return undefined
    const t = setInterval(() => setNow(Date.now()), 250)
    return () => clearInterval(t)
  }, [auto?.deadline])
  if (!auto?.on) return null
  const secs = auto.deadline ? Math.max(0, Math.ceil((auto.deadline - now) / 1000)) : null
  const a = auto.answer
  const verdict = a?.status === 'right' ? '✓ Correct' : a?.status === 'wrong' ? (a.text ? '✗ Not quite' : "✗ Time's up") : 'Judging…'
  return (
    <div className="auto-strip">
      {a && (a.text || a.status !== 'judging') && (
        <p className={`result ${a.status === 'right' ? 'good' : a.status === 'wrong' ? 'bad' : 'muted'}`}>
          {a.name}{a.text ? <>: “{a.text}”</> : ''} {verdict}
        </p>
      )}
      {secs != null && <p className="muted mono">{secs}s</p>}
    </div>
  )
}

function useStageSounds(state) {
  const prev = useRef(null)
  useEffect(() => {
    if (!state) return
    const g = state.game
    const holding = g?.stage === 'buzz' && !!g.intro // buzzers wait for a pop-up card
    const key = `${state.phase}|${g?.stage || ''}|${g?.active ? `${g.active.cat}:${g.active.idx}` : ''}|${g?.buzzed?.playerId || ''}|${(g?.lockedTeamIds || []).length}|${holding}`
    const was = prev.current
    prev.current = { key, phase: state.phase, stage: g?.stage, holding }
    if (!was || was.key === key) return
    if (state.phase === 'end' && was.phase !== 'end') return sfx.win()
    if (state.phase !== 'game' || !g) return
    const stage = g.stage
    if (stage === 'buzz' && was.stage === 'buzz' && was.holding && !holding) return sfx.open() // the card closed
    if (stage === was.stage && stage !== 'buzz') return
    switch (stage) {
      case 'wager': return sfx.dailyDouble()
      case 'stone': return sfx.stone()
      case 'clue': return sfx.select()
      case 'buzz': return was.stage === 'answering' || (g.lastResult?.firstShot && !g.lastResult.passed) ? sfx.wrong() : holding ? sfx.reveal() : sfx.open()
      case 'answering': return sfx.buzz()
      case 'reveal': {
        const r = g.lastResult
        if (r?.stone) return sfx.correct()
        if (r?.correct) return sfx.correct()
        if (r && !r.nobody && !r.correct) return sfx.wrong()
        return sfx.reveal()
      }
      default: return undefined
    }
  }, [state])
}

function Lobby({ state }) {
  const loose = state.players.filter(p => !p.teamId)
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
      <div>
        {state.teams.length === 0 ? (
          <p className="empty-note">No teams yet. Join on your phone and start one.</p>
        ) : (
          <div className="team-grid">
            {state.teams.map(t => (
              <div key={t.id} className="team-card" style={teamStyle(t.color)}>
                <h3><TeamMark team={t} />{t.icon && ' '}{t.name}</h3>
                <ul>
                  {t.members.map(m => (
                    <li key={m.id} className={m.connected ? '' : 'offline'}>
                      {m.name}{m.heroId && <span className="hero-tag">{heroLabel(m.heroId)}</span>} {m.id === t.leaderId && <span className="crown" title="Team leader">👑</span>}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
        {loose.length > 0 && (
          <p className="unassigned">Still choosing a team: {loose.map(p => p.name).join(', ')}</p>
        )}
        <HowToPlay game="jeopardy" className="lobby-how" />
        <FestivePhoto every={7000} className="lobby-photo" />
      </div>
    </div>
  )
}

function Game({ state }) {
  const g = state.game
  const picker = findTeam(state, g.pickingTeamId)
  switch (g.stage) {
    case 'board': return <Board state={state} picker={picker} />
    case 'wager': return <DailyDouble state={state} picker={picker} />
    case 'stone': return <StoneVote state={state} picker={picker} />
    case 'clue':
    case 'buzz':
    case 'answering':
    case 'dd-clue': return <Clue state={state} picker={picker} />
    case 'reveal': return state.game.lastResult?.stone ? <StoneReveal state={state} /> : <Reveal state={state} />
    default: return null
  }
}

function Board({ state, picker }) {
  const g = state.game
  const active = g.active
  return (
    <>
      {picker && (
        <p className="picking" style={teamStyle(picker.color)}>
          <b>{picker.name}</b> is picking
        </p>
      )}
      <div className="board" style={{ '--cols': g.board.length }}>
        {g.board.map((c, ci) => <div key={`h${ci}`} className="board-cat" style={{ gridColumn: ci + 1, gridRow: 1 }}>{c.name}</div>)}
        {g.board.map((c, ci) => c.clues.map((cl, i) => {
          const isActive = active && active.cat === ci && active.idx === i
          return (
            <div key={`${ci}-${i}`} className={`board-cell${cl.done && !isActive ? ' done' : ''}${isActive ? ' active' : ''}`} style={{ gridColumn: ci + 1, gridRow: i + 2 }}>
              {cl.value}
            </div>
          )
        }))}
      </div>
    </>
  )
}

function DailyDouble({ state, picker }) {
  const g = state.game
  return (
    <div className="clue-screen dd-splash">
      <div className="dd-word">Daily Double!</div>
      {g.active && <p className="clue-meta"><b>{g.active.category}</b> for {g.active.value}</p>}
      {picker && (
        <div className="banner answering" style={teamStyle(picker.color)}>
          {picker.name} plays alone
        </div>
      )}
      <p className="dd-wager">{g.wager != null ? `Wager: ${g.wager}` : 'Placing their wager…'}</p>
      <FestivePhoto key={g.active ? `${g.active.cat}:${g.active.idx}` : 'dd'} className="dd-photo" />
    </div>
  )
}

function StoneVote({ state, picker }) {
  const g = state.game
  const a = g.active
  const v = g.vote
  return (
    <div className="stone-screen" style={{ '--gem': a.stoneColor }}>
      <Gem color={a.stoneColor} size={140} />
      <div className="stone-word">The {a.stone} Stone</div>
      {a.prompt && <p className="muted">Answered right! Now the room decides who on <b style={{ color: picker?.color }}>{picker?.name}</b> claims the stone:</p>}
      <p className="stone-prompt">{a.prompt || a.question}</p>
      <p className="muted">Everyone else: vote on your phone for who on <b style={{ color: picker?.color }}>{picker?.name}</b> fits best.</p>
      {v && (
        <>
          <div className="candidates">{v.candidates.map(c => <span key={c.id} className="candidate">{c.name}</span>)}</div>
          <p className="vote-meter">{v.votedCount} of {v.voterCount} votes in</p>
        </>
      )}
      <AutoStrip state={state} />
    </div>
  )
}

function StoneReveal({ state }) {
  const g = state.game
  const a = g.active
  const r = g.lastResult
  const team = findTeam(state, r.teamId)
  const stone = state.stones.find(s => s.stone === r.stone)
  return (
    <div className="stone-screen" style={{ '--gem': stone?.color }}>
      <Gem color={stone?.color || '#fff'} size={120} />
      <p className="clue-meta">The {r.stone} Stone goes to</p>
      <div className="stone-word">{r.playerName}</div>
      <p className="result good">{team?.name} {signed(r.delta)}</p>
      {stone && <p className="stone-prompt" style={{ fontSize: '1.2em' }}>Power in Civil War: {stone.power}</p>}
      {r.votes?.length > 0 && (
        <ul className="tally">{r.votes.map(x => <li key={x.id}>{x.name} <b>{x.n}</b></li>)}</ul>
      )}
      {a && <p className="muted">{a.prompt || a.question}</p>}
    </div>
  )
}

function Clue({ state, picker }) {
  const g = state.game
  const a = g.active
  if (!a) return null
  const locked = g.lockedTeamIds.map(id => findTeam(state, id)).filter(Boolean)
  const buzzedTeam = g.buzzed ? findTeam(state, g.buzzed.teamId) : null
  return (
    <div className="clue-screen">
      <p className="clue-meta">
        <b>{a.category}</b> {a.dailyDouble ? `Daily Double, wager ${g.wager ?? "?"}` : `for ${a.value}`}
      </p>
      <p className="clue-text">{a.question}</p>
      {a.stone && <p className="clue-meta" style={{ color: a.stoneColor }}>The {a.stone} Stone is at stake: get it right to claim the vote</p>}
      {g.stage === 'clue' && (g.firstShot && picker
        ? <div className="banner answering" style={teamStyle(picker.color)}>{picker.name}: first shot. Answer or pass</div>
        : <div className="banner">Listen up — buzzers open soon</div>)}
      {g.stage === 'buzz' && g.lastResult?.firstShot && <FirstShotMiss state={state} />}
      {g.stage === 'buzz' && <BuzzBanner g={g} />}
      {g.stage === 'answering' && g.buzzed && (
        <div className="banner answering" style={teamStyle(buzzedTeam?.color)}>
          {g.buzzed.name} for {buzzedTeam?.name || 'their team'}{state.auto?.on ? ': answer on your phone' : ''}
        </div>
      )}
      <AutoStrip state={state} />
      {g.stage === 'dd-clue' && picker && (
        <div className="banner answering" style={teamStyle(picker.color)}>{picker.name}, your answer?</div>
      )}
      {locked.length > 0 && g.stage !== 'dd-clue' && (
        <p className="locked-row">
          Locked out:{' '}
          {locked.map(t => <span key={t.id} className="chip" style={teamStyle(t.color)}><TeamMark team={t} fallback={<span className="dot" />} />{t.name}</span>)}
        </p>
      )}
    </div>
  )
}

function FirstShotMiss({ state }) {
  const r = state.game.lastResult
  const team = findTeam(state, r.teamId)
  return <p className={`result ${r.passed ? 'muted' : 'bad'}`}>{team?.name} {r.passed ? 'passed' : `missed ${signed(r.delta)}`}</p>
}

function Reveal({ state }) {
  const g = state.game
  const a = g.active
  const r = g.lastResult
  const team = r?.teamId ? findTeam(state, r.teamId) : null
  let line = null
  if (r?.nobody || !r) line = <p className="result muted">Nobody got this one.</p>
  else if (r.correct) line = <p className="result good">{r.playerName ? `${r.playerName} nailed it — ` : ''}{team?.name} {signed(r.delta)}</p>
  else line = <p className="result bad">{team?.name} {signed(r.delta)}</p>
  return (
    <div className="clue-screen">
      {a && <p className="clue-meta"><b>{a.category}</b> {a.dailyDouble ? "Daily Double" : `for ${a.value}`}</p>}
      {a && <p className="clue-text" style={{ fontSize: '1.6em', opacity: .8 }}>{a.question}</p>}
      {a?.answer && <p className="answer-text">{a.answer}</p>}
      {line}
      <AutoStrip state={state} />
      <FestivePhoto key={a ? `${a.cat}:${a.idx}` : 'reveal'} className="reveal-photo" />
    </div>
  )
}

function End({ state }) {
  const ranked = [...state.teams].sort((a, b) => b.score - a.score)
  const top = ranked[0]
  const tied = ranked.filter(t => top && t.score === top.score)
  return (
    <div className="end-screen">
      {top ? (
        <>
          <p className="clue-meta">{tied.length > 1 ? 'A tie at the top!' : 'Victory over Doom goes to…'}</p>
          <div className="winner-name" style={teamStyle(tied.length > 1 ? null : top.color)}>
            {tied.map(t => t.name).join(' & ')}
          </div>
          <ol className="standings">
            {ranked.map((t, i) => (
              <li key={t.id} style={teamStyle(t.color)}>
                <span className="place">{i + 1}</span><TeamMark team={t} />{t.name}<span className="pts">{t.score}</span>
              </li>
            ))}
          </ol>
          {state.stones.some(s => s.holder) && (
            <div style={{ marginTop: '3vh', textAlign: 'left' }}>
              <p className="clue-meta" style={{ textAlign: 'center', marginBottom: '1.5vh' }}>Stone holders: bring these powers to Civil War</p>
              <Gauntlet stones={state.stones.filter(s => s.holder)} />
            </div>
          )}
        </>
      ) : <TitleMark title={state.title} />}
    </div>
  )
}

/** "Buzz in now!", or a countdown while a pop-up card is up. */
function BuzzBanner({ g }) {
  const wait = useIntroLeft(g.intro)
  if (wait) return <div className="banner">Buzzers open in {Math.ceil(wait / 1000)}s</div>
  return <div className="banner live">{g.lastResult?.firstShot ? 'Other teams: buzz in now!' : 'Buzz in now!'}</div>
}
