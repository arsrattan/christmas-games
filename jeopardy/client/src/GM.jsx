import React, { useState } from 'react'
import { useRoomState, useHello, useConnected, send } from './socket.js'
import { TitleMark, TeamMark, Gauntlet, useToast, ackWith, ConfirmButton, teamStyle, findTeam, signed } from './components.jsx'
import { heroLabel } from '../../../shared/heroes.js'
import { useIntroLeft } from '../../../shared/Explain.jsx'

const STAGE_LABEL = {
  board: 'Picking a clue',
  clue: 'First shot',
  buzz: 'Buzzers open',
  answering: 'Someone is answering',
  wager: 'Daily Double wager',
  'dd-clue': 'Daily Double clue',
  reveal: 'Answer revealed',
  stone: 'Infinity Stone vote',
}

/** Game-master console — sees the answer, drives the game. */
export default function GM() {
  const state = useRoomState()
  const connected = useConnected()
  const [toast, show] = useToast()
  useHello(() => ({ role: 'gm' }), [], show)
  const act = (type, payload) => send(type, payload, ackWith(show))

  if (!state) return <div className="gm"><p className="muted">Connecting…</p></div>

  return (
    <div className="gm">
      {!connected && <div className="conn-pill">Reconnecting…</div>}
      <header className="gm-head">
        <TitleMark title={state.title} stacked={false} as="h1" />
        <span className="tag">Game master console, room {state.code}</span>
        <span className="spacer" />
        {state.phase !== 'lobby' && (
          <ConfirmButton onConfirm={() => act('reset')} confirmLabel="Tap again: reset to lobby">Reset to lobby</ConfirmButton>
        )}
      </header>

      {state.phase === 'lobby' && <Lobby state={state} act={act} />}
      {state.phase === 'game' && state.game && (
        <div className="gm-cols">
          <GamePanel state={state} act={act} />
          <div className="stack">
            <Teams state={state} act={act} />
            <Stones state={state} act={act} />
            <div className="panel">
              <ConfirmButton className="btn cran small" onConfirm={() => act('end-game')} confirmLabel="Tap again: end game">End game now</ConfirmButton>
            </div>
          </div>
        </div>
      )}
      {state.phase === 'end' && (
        <div className="gm-cols">
          <div className="panel stack">
            <h2>Game over</h2>
            <p className="muted">The TV is showing final standings and who holds each stone. Reset to lobby to play again with the same teams (this also clears the stones).</p>
            <ConfirmButton className="btn" onConfirm={() => act('reset')} confirmLabel="Tap again: reset">Reset to lobby</ConfirmButton>
          </div>
          <div className="stack"><Teams state={state} act={act} /><Stones state={state} act={act} /></div>
        </div>
      )}
      {toast}
    </div>
  )
}

function Lobby({ state, act }) {
  const q = state.questions || {}
  const teamCount = state.teams.length
  return (
    <div className="gm-cols">
      <div className="stack">
        <div className="panel stack">
          <h2>Questions</h2>
          <p>
            <b>{q.clueCount ?? 0}</b> clues across <b>{q.categories?.length ?? 0}</b> categories, loaded from{' '}
            <b>{q.source === 'sheet' ? 'the Google Sheet' : 'the CSV file'}</b>.
          </p>
          {q.categories?.length > 0 && <p className="muted">{q.categories.join(', ')}</p>}
          {q.error && <p className="err">{q.error}</p>}
          <div className="row"><button className="btn ghost small" onClick={() => act('reload-questions')}>Reload questions</button></div>
        </div>
        <div className="panel stack">
          <h2>Ready?</h2>
          <p className="muted">
            {teamCount === 0 ? 'Nobody has made a team yet.' : `${teamCount} team${teamCount === 1 ? '' : 's'}, ${state.players.length} player${state.players.length === 1 ? '' : 's'}.`}{' '}
            A random team picks first. Infinity Stone tiles look like normal clues until someone picks them.
          </p>
          <button className="btn gold" disabled={teamCount === 0 || !q.clueCount} onClick={() => act('start-game')}>Start game</button>
        </div>
      </div>
      <Teams state={state} act={act} />
    </div>
  )
}

function GamePanel({ state, act }) {
  const g = state.game
  const a = g.active
  const picker = findTeam(state, g.pickingTeamId)
  const buzzedTeam = g.buzzed ? findTeam(state, g.buzzed.teamId) : null
  const answer = state.secret?.answer ?? a?.answer
  const [wager, setWager] = useState('')
  const half = a ? Math.floor(a.value / 2) : 0
  const holdSecs = Math.ceil(useIntroLeft(g.intro) / 1000)

  return (
    <div className="stack">
      <div className="panel stack">
        <div className="row">
          <span className="stage-tag">{STAGE_LABEL[g.stage] || g.stage}</span>
          <button className={`btn small ${state.auto?.on ? 'sage' : 'ghost'}`} onClick={() => act('auto-host', { on: !state.auto?.on })}
            title="The TV reads clues, buzzers open on their own, phones answer and Claude judges">
            {state.auto?.on ? 'Auto host: on' : 'Auto host: off'}
          </button>
          <span className="spacer" />
          <label className="row muted" style={{ gap: 6 }}>
            Picking:
            <select className="field" style={{ width: 'auto' }} value={g.pickingTeamId || ''} onChange={e => act('set-picker', { teamId: e.target.value })}>
              {!g.pickingTeamId && <option value="">—</option>}
              {state.teams.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </label>
        </div>

        {a && (
          <>
            <p className="muted"><b style={{ color: 'var(--gold-soft)' }}>{a.category}</b> for {a.value}{a.dailyDouble ? ' (Daily Double)' : ''}</p>
            <p className="gm-clue">{a.question}</p>
            {a.prompt && <p className="muted">Then the vote: <b>{a.prompt}</b></p>}
            {a.audio && (
              <div className="row gm-tune">
                <span className="muted">♪ Song clip on the TV{g.tune?.cmd === 'play' ? ' (playing)' : ''}:</span>
                <button className="btn gold small" onClick={() => act('tune', { cmd: 'play' })}>▶ Play from the top</button>
                <button className="btn ghost small" onClick={() => act('tune', { cmd: 'stop' })}>■ Stop</button>
              </div>
            )}
            <div className="secret">
              <div className="k">Answer (secret)</div>
              <div className="v">{answer || '—'}</div>
            </div>
          </>
        )}

        {state.auto?.on && state.auto.answer && (
          <p className="muted">Auto host: <b>{state.auto.answer.name}</b> answered “{state.auto.answer.text || '(nothing)'}”: {state.auto.answer.status}. Your taps still override.</p>
        )}
        {g.stage === 'board' && <p>Waiting for <b style={{ color: picker?.color }}>{picker?.name || 'a team'}</b> to pick, or pick for them below.</p>}

        {g.stage === 'clue' && g.firstShot && (
          <>
            <p style={{ fontSize: '1.2rem' }}>Read it out. <b style={{ color: picker?.color }}>{picker?.name}</b> answers first.</p>
            <div className="row">
              <button className="btn sage" onClick={() => act('judge', { correct: true })}>Correct {signed(a.value)}</button>
              <button className="btn cran" onClick={() => act('judge', { correct: false })}>Wrong {signed(-half)}</button>
              <button className="btn gold" onClick={() => act('pass')}>They pass</button>
            </div>
            <p className="muted" style={{ fontSize: '.9rem' }}>Wrong or pass opens the buzzers to the other teams.</p>
            <div className="row">
              <button className="btn ghost small" onClick={() => act('open-buzzers')}>Skip first shot: open buzzers to all</button>
              <button className="btn ghost small" onClick={() => act('nobody')}>Nobody / skip clue</button>
            </div>
          </>
        )}
        {g.stage === 'clue' && !g.firstShot && (
          <div className="row">
            <button className="btn gold" onClick={() => act('open-buzzers')}>Open buzzers</button>
            <button className="btn ghost" onClick={() => act('nobody')}>Nobody / skip</button>
          </div>
        )}

        {g.stage === 'buzz' && (
          <>
            {g.lastResult?.firstShot && <ResultLine state={state} />}
            <p>{holdSecs ? `Buzzers open in ${holdSecs}s (the explainer card is up).` : `Buzzers are open${g.lastResult?.firstShot ? ' for the other teams' : ''}.`}{g.lockedTeamIds.length > 0 && <> Locked out: {g.lockedTeamIds.map(id => findTeam(state, id)?.name).filter(Boolean).join(', ')}.</>}</p>
            <div className="row"><button className="btn ghost" onClick={() => act('nobody')}>Nobody got it</button></div>
          </>
        )}

        {g.stage === 'answering' && g.buzzed && (
          <>
            <p style={{ fontSize: '1.2rem' }}><b>{g.buzzed.name}</b> for <b style={{ color: buzzedTeam?.color }}>{buzzedTeam?.name}</b> is answering.</p>
            <div className="row">
              <button className="btn sage" onClick={() => act('judge', { correct: true })}>Correct {signed(a.value)}</button>
              <button className="btn cran" onClick={() => act('judge', { correct: false })}>Wrong {signed(-half)}</button>
              <button className="btn ghost" onClick={() => act('nobody')}>Nobody</button>
            </div>
          </>
        )}

        {g.stage === 'wager' && (
          <>
            <p><b style={{ color: picker?.color }}>{picker?.name}</b> is wagering (5 to {g.wagerMax ?? '?'}).{g.wager != null && <> Current: <b>{g.wager}</b></>}</p>
            <div className="row">
              <input className="gm-input" type="number" inputMode="numeric" min={5} max={g.wagerMax ?? undefined} value={wager} onChange={e => setWager(e.target.value)} placeholder="Wager" />
              <button className="btn small" disabled={wager === ''} onClick={() => { act('set-wager', { amount: Number(wager) }); setWager('') }}>Set wager</button>
            </div>
          </>
        )}

        {g.stage === 'dd-clue' && (
          <>
            <p><b style={{ color: picker?.color }}>{picker?.name}</b> answers for <b>{g.wager}</b>.</p>
            <div className="row">
              <button className="btn sage" onClick={() => act('judge', { correct: true })}>Correct {signed(g.wager || 0)}</button>
              <button className="btn cran" onClick={() => act('judge', { correct: false })}>Wrong {signed(-(g.wager || 0))}</button>
            </div>
          </>
        )}

        {g.stage === 'stone' && <StonePanel state={state} act={act} picker={picker} />}

        {g.stage === 'reveal' && (
          <>
            <ResultLine state={state} />
            <div className="row"><button className="btn gold" onClick={() => act('back-to-board')}>Back to board</button></div>
          </>
        )}
      </div>

      <div className="panel">
        <h2>Board</h2>
        <p className="muted" style={{ marginBottom: 8 }}>{g.stage === 'board' ? `Tap a clue to pick it for ${picker?.name || 'the picking team'}.` : 'Picking unlocks when the board is showing.'}</p>
        <div className="gm-board" style={{ '--cols': g.board.length }}>
          {g.board.map((c, ci) => <div key={`h${ci}`} className="cat" style={{ gridColumn: ci + 1, gridRow: 1 }}>{c.name}</div>)}
          {g.board.map((c, ci) => c.clues.map((cl, i) => (
            <button
              key={`${ci}-${i}`}
              style={{ gridColumn: ci + 1, gridRow: i + 2 }}
              disabled={cl.done || g.stage !== 'board'}
              onClick={() => act('select', { cat: ci, idx: i })}
            >
              {cl.value}
            </button>
          )))}
        </div>
      </div>
    </div>
  )
}

function StonePanel({ state, act, picker }) {
  const g = state.game
  const tally = state.secret?.tally || []
  const top = Math.max(0, ...tally.map(t => t.n))
  return (
    <>
      <p>
        The room votes on <b style={{ color: picker?.color }}>{picker?.name}</b>: {g.vote?.votedCount ?? 0} of {g.vote?.voterCount ?? 0} votes in.
        {' '}Read the prompt out loud, give people a moment, then close the vote.
      </p>
      <div className="stack" style={{ gap: 6 }}>
        {tally.map(t => (
          <div key={t.id} className="row">
            <span style={{ minWidth: 120, fontWeight: 800 }}>{t.name}</span>
            <span className="muted">{t.n} vote{t.n === 1 ? '' : 's'}{t.n === top && top > 0 ? ' · leading' : ''}</span>
            <span className="spacer" />
            <button className="btn ghost small" onClick={() => act('award-stone', { playerId: t.id })}>Award to {t.name}</button>
          </div>
        ))}
      </div>
      <div className="row"><button className="btn gold" onClick={() => act('close-vote')}>Close vote and award</button></div>
      <p className="muted" style={{ fontSize: '.9rem' }}>The winner gets the stone and their team gets the tile's points. On a tie, tap the name you want.</p>
    </>
  )
}

function Stones({ state, act }) {
  if (!state.stones?.some(s => s.holder)) return null
  return (
    <div className="panel stack">
      <h2>Infinity Stones</h2>
      <Gauntlet stones={state.stones.filter(s => s.holder)} />
      <div className="row">
        {state.stones.filter(s => s.holder).map(s => (
          <ConfirmButton key={s.stone} onConfirm={() => act('clear-stone', { stone: s.stone })} confirmLabel={`Clear ${s.stone}?`}>Clear {s.stone}</ConfirmButton>
        ))}
      </div>
    </div>
  )
}

function ResultLine({ state }) {
  const r = state.game.lastResult
  if (!r || r.nobody) return <p className="muted">Nobody scored.</p>
  const t = findTeam(state, r.teamId)
  if (r.passed) return <p className="muted" style={{ fontSize: '1.1rem' }}>{t?.name} passed.</p>
  return (
    <p className={r.correct ? 'result good' : 'result bad'} style={{ fontSize: '1.1rem' }}>
      {r.playerName ? `${r.playerName}, ` : ''}{t?.name}: {signed(r.delta)}
    </p>
  )
}

function Teams({ state, act }) {
  const loose = state.players.filter(p => !p.teamId)
  return (
    <div className="panel">
      <h2>Teams</h2>
      {state.teams.length === 0 && <p className="muted">No teams yet.</p>}
      {state.teams.map(t => <TeamBlock key={t.id} team={t} state={state} act={act} />)}
      {loose.length > 0 && (
        <div style={{ marginTop: 14 }}>
          <p className="muted"><b>No team yet</b></p>
          {loose.map(p => <PlayerRow key={p.id} player={p} teamId="" state={state} act={act} />)}
        </div>
      )}
    </div>
  )
}

function TeamBlock({ team, state, act }) {
  const [custom, setCustom] = useState('')
  const adjust = delta => act('adjust-score', { teamId: team.id, delta })
  return (
    <div className="gm-team" style={teamStyle(team.color)}>
      <div className="row">
        <TeamMark team={team} />
        <span className="name">{team.name}</span>
        <span className="spacer" />
        <span className="pts">{team.score}</span>
      </div>
      {team.members.map(m => (
        <PlayerRow key={m.id} player={m} teamId={team.id} isLeader={m.id === team.leaderId} state={state} act={act} />
      ))}
      <div className="row" style={{ marginTop: 6, gap: 6 }}>
        <button className="btn ghost small" onClick={() => adjust(-100)}>−100</button>
        <button className="btn ghost small" onClick={() => adjust(100)}>+100</button>
        <input className="gm-input" type="number" inputMode="numeric" placeholder="±" value={custom} onChange={e => setCustom(e.target.value)} />
        <button
          className="btn small"
          disabled={!custom || Number.isNaN(Number(custom)) || Number(custom) === 0}
          onClick={() => { adjust(Math.round(Number(custom))); setCustom('') }}
        >
          Apply
        </button>
      </div>
    </div>
  )
}

function PlayerRow({ player, teamId, isLeader, state, act }) {
  return (
    <div className={`gm-player${player.connected ? '' : ' offline'}`}>
      <span>{player.name}{player.heroId && <span className="hero-tag">{heroLabel(player.heroId)}</span>}{isLeader && ' 👑'}{!player.connected && ' (offline)'}</span>
      <span className="spacer" />
      <select
        value={teamId}
        aria-label={`Move ${player.name} to team`}
        onChange={e => e.target.value && act('move-player', { playerId: player.id, teamId: e.target.value })}
      >
        {!teamId && <option value="">Move to…</option>}
        {state.teams.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
      </select>
      <ConfirmButton onConfirm={() => act('kick', { playerId: player.id })} confirmLabel="Kick?">✕</ConfirmButton>
    </div>
  )
}
