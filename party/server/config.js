// Loads party.config.yaml (see the comments in that file), then lets env vars override any of it
// (see ENV below), so a host like Railway can be configured from its Variables page alone.
// Never throws for a bad value: it falls back to the default and records a warning that the GM
// console and the server log show. Only a file that isn't valid YAML stops the server.
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import YAML from 'yaml'
import { resolveAudio } from '../../shared/media-files.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
export const REPO_ROOT = path.resolve(__dirname, '..', '..')
const IMAGE_RE = /\.(svg|png|jpe?g|gif|webp|avif)$/i

export const GAME_IDS = ['jeopardy', 'faceoff']
const DEFAULTS = {
  title: 'Avengers: Merry Doomsday',
  roomCode: 'DOOM',
  games: {
    jeopardy: { title: 'MCU Jeopardy', enabled: true, sheetCsvUrl: '', autoHost: false, readAloud: false },
    faceoff: { title: 'Multiverse Face-Off', enabled: true, sheetCsvUrl: '', wilds: 6, cardsPerGame: 100, matching: 'free' },
  },
  teams: [
    { name: 'Avengers', color: '#d0433b' },
    { name: 'X-Men', color: '#e7b93c' },
    { name: 'Fantastic Four', color: '#4a9fe8' },
  ],
  // background music on the TV, per screen: built-in "carols" / "heroic", "off", or files/URLs
  music: { volume: 30, lobby: ['carols'], jeopardy: ['carols'], faceoff: ['heroic'] },
}
export const MUSIC_SCENES = ['lobby', ...GAME_IDS]
export const BUILTIN_MUSIC = ['carols', 'heroic']

// Env var -> setting. Unset or empty means "use the file". Teams are numbered in file order
// (1 = the first team in party.config.yaml); a number past the end adds a team.
export const ENV = {
  PARTY_TITLE: 'title',
  ROOM_CODE: 'roomCode',
  JEOPARDY_TITLE: 'games.jeopardy.title',
  JEOPARDY_ENABLED: 'games.jeopardy.enabled',
  JEOPARDY_SHEET_CSV_URL: 'games.jeopardy.sheetCsvUrl',
  FACEOFF_TITLE: 'games.faceoff.title',
  FACEOFF_ENABLED: 'games.faceoff.enabled',
  FACEOFF_SHEET_CSV_URL: 'games.faceoff.sheetCsvUrl',
  FACEOFF_WILDS: 'games.faceoff.wilds',
  FACEOFF_CARDS_PER_GAME: 'games.faceoff.cardsPerGame',
  FACEOFF_MATCHING: 'games.faceoff.matching',
  JEOPARDY_AUTO_HOST: 'games.jeopardy.autoHost',
  JEOPARDY_READ_ALOUD: 'games.jeopardy.readAloud',
  MUSIC_VOLUME: 'music.volume',
  MUSIC_LOBBY: 'music.lobby',
  MUSIC_JEOPARDY: 'music.jeopardy',
  MUSIC_FACEOFF: 'music.faceoff',
}
const TEAM_ENV = /^TEAM_(\d{1,2})_(NAME|COLOR|ICON)$/
const MAX_TEAMS = 12
const BOOL = { true: true, yes: true, on: true, 1: true, false: false, no: false, off: false, 0: false }

/** Copies env overrides onto the parsed file. Returns { raw, from: Map(setting -> env var) }. */
function applyEnv(fileRaw, env, warnings) {
  const raw = structuredClone(fileRaw)
  const from = new Map()
  for (const [name, key] of Object.entries(ENV)) {
    let v = env[name]?.trim()
    if (!v) continue
    if (key.endsWith('.enabled')) {
      if (!(v.toLowerCase() in BOOL)) { warnings.push(`${name}="${v}" should be true or false; ignored.`); continue }
      v = BOOL[v.toLowerCase()]
    }
    const parts = key.split('.')
    let o = raw
    for (const p of parts.slice(0, -1)) o = o[p] && typeof o[p] === 'object' && !Array.isArray(o[p]) ? o[p] : (o[p] = {})
    o[parts.at(-1)] = v
    from.set(key, name)
  }
  const teamVars = Object.keys(env).filter(k => TEAM_ENV.test(k) && env[k]?.trim()).sort()
  if (teamVars.length) {
    if (!Array.isArray(raw.teams)) raw.teams = raw.teams === undefined ? structuredClone(DEFAULTS.teams) : []
    for (const name of teamVars) {
      const [, n, field] = name.match(TEAM_ENV)
      const i = Number(n) - 1
      if (i < 0 || i >= MAX_TEAMS) { warnings.push(`${name}: teams are numbered 1–${MAX_TEAMS}; ignored.`); continue }
      while (raw.teams.length <= i) raw.teams.push({})
      if (!raw.teams[i] || typeof raw.teams[i] !== 'object') raw.teams[i] = {}
      raw.teams[i][field.toLowerCase()] = env[name].trim()
      from.set(`teams.${i}.${field.toLowerCase()}`, name)
    }
  }
  return { raw, from }
}

/**
 * Local convenience: reads KEY=value lines from .env at the repo root into process.env, the same
 * variables you'd set on Railway. Variables already set in the real environment win.
 * PARTY_DOTENV=0 skips it (the tests do, so a local .env can't change what they check).
 */
export function loadDotEnv() {
  const f = path.join(REPO_ROOT, '.env')
  if (process.env.PARTY_DOTENV === '0' || !fs.existsSync(f)) return null
  process.loadEnvFile(f)
  return f
}

export function configFile() {
  return path.resolve(REPO_ROOT, process.env.PARTY_CONFIG || 'party.config.yaml')
}

const str = (v, max) => (typeof v === 'string' || typeof v === 'number' ? String(v).trim().slice(0, max) : '')

/**
 * Returns { title, roomCode, games: [{ id, title, enabled, sheetCsvUrl, wilds? }], teams: [{ name, color, icon }],
 *           iconFiles: Map(servedPath -> absolute file), warnings: string[], file }.
 * Local icons are served at /team-icons/<n>-<name>; URLs pass through.
 */
export function loadConfig(file = configFile(), env = process.env) {
  const warnings = []
  let raw = {}
  if (fs.existsSync(file)) {
    const doc = YAML.parseDocument(fs.readFileSync(file, 'utf8'))
    if (doc.errors.length) {
      const e = doc.errors[0]
      throw new Error(`${path.relative(REPO_ROOT, file)} line ${e.linePos?.[0]?.line ?? '?'}: ${e.message.split('\n')[0]}`)
    }
    raw = doc.toJS() || {}
    if (typeof raw !== 'object' || Array.isArray(raw)) { warnings.push('The config file should be a list of settings; using defaults.'); raw = {} }
  } else {
    warnings.push(`No ${path.relative(REPO_ROOT, file)}; using the built-in defaults and env vars.`)
  }
  const applied = applyEnv(raw, env, warnings)
  raw = applied.raw
  // name a setting the way the user wrote it: the env var if it came from one
  const where = key => applied.from.get(key) || key

  const title = str(raw.title, 60) || DEFAULTS.title

  let roomCode = str(raw.roomCode, 20).toUpperCase().replace(/\s+/g, '')
  if (!/^[A-Z0-9]{2,8}$/.test(roomCode)) {
    if (roomCode) warnings.push(`${where('roomCode')} "${roomCode}" should be 2–8 letters or numbers; using ${DEFAULTS.roomCode}.`)
    roomCode = DEFAULTS.roomCode
  }

  const games = GAME_IDS.map(id => {
    const d = DEFAULTS.games[id]
    const g = raw.games?.[id] && typeof raw.games[id] === 'object' ? raw.games[id] : {}
    const out = {
      id,
      title: str(g.title, 40) || d.title,
      enabled: g.enabled === undefined ? true : g.enabled !== false && g.enabled !== 'false',
      sheetCsvUrl: str(g.sheetCsvUrl, 500),
    }
    if (out.sheetCsvUrl && !/^https?:\/\//i.test(out.sheetCsvUrl)) {
      warnings.push(`${where(`games.${id}.sheetCsvUrl`)} should start with https://; ignoring it.`)
      out.sheetCsvUrl = ''
    }
    if (id === 'jeopardy') {
      const v = g.autoHost === undefined ? d.autoHost : g.autoHost
      out.autoHost = v === true || /^(1|true|yes|on)$/i.test(String(v))
      const ra = g.readAloud === undefined ? d.readAloud : g.readAloud
      out.readAloud = ra === true || /^(1|true|yes|on)$/i.test(String(ra))
      if (!(v === true || v === false || /^(1|0|true|false|yes|no|on|off)$/i.test(String(v)))) warnings.push(`${where('games.jeopardy.autoHost')} should be true or false; using false.`)
    }
    if (id === 'faceoff') {
      const w = g.wilds === undefined ? d.wilds : Number(g.wilds)
      out.wilds = Number.isInteger(w) && w >= 0 && w <= 12 ? w : d.wilds
      if (out.wilds !== w) warnings.push(`${where('games.faceoff.wilds')} should be a whole number 0–12; using ${d.wilds}.`)
      const cpg = g.cardsPerGame
      const n = cpg === undefined || cpg === "" ? d.cardsPerGame : /^all$/i.test(String(cpg).trim()) ? 0 : Number(cpg)
      out.cardsPerGame = Number.isInteger(n) && (n === 0 || n >= 20) ? n : d.cardsPerGame
      const mm = g.matching === undefined || g.matching === '' ? d.matching : String(g.matching).trim().toLowerCase()
      out.matching = mm === 'free' || mm === 'forced' ? mm : d.matching
      if (out.matching !== mm) warnings.push(`${where('games.faceoff.matching')} should be "free" or "forced"; using ${d.matching}.`)
      if (out.cardsPerGame !== n) warnings.push(`${where('games.faceoff.cardsPerGame')} should be "all" or a whole number of 20 or more; using ${d.cardsPerGame}.`)
    }
    return out
  })
  if (raw.games && typeof raw.games === 'object') {
    for (const k of Object.keys(raw.games)) if (!GAME_IDS.includes(k)) warnings.push(`games.${k} isn't a game this server has (${GAME_IDS.join(', ')}); ignored.`)
  }
  if (!games.some(g => g.enabled)) warnings.push('Every game is disabled: the GM will have nothing to launch.')

  const iconFiles = new Map()
  const rawTeams = Array.isArray(raw.teams) ? raw.teams : (raw.teams === undefined ? DEFAULTS.teams : [])
  if (raw.teams !== undefined && !Array.isArray(raw.teams)) warnings.push('teams should be a list (each line starting with "- name:"); using none.')
  const seen = new Set()
  const teams = []
  const via = (i, field) => (applied.from.has(`teams.${i}.${field}`) ? ` (${applied.from.get(`teams.${i}.${field}`)})` : '')
  rawTeams.forEach((t, i) => {
    const name = str(t?.name, 24)
    if (!name) return warnings.push(`Team #${i + 1} has no name (TEAM_${i + 1}_NAME or teams in the file); skipped.`)
    if (seen.has(name.toLowerCase())) return warnings.push(`Team "${name}" is listed twice; kept the first.`)
    seen.add(name.toLowerCase())
    let color = str(t.color, 40)
    if (color && !isColor(color)) { warnings.push(`Team "${name}"${via(i, 'color')}: "${color}" isn't a color; using the default.`); color = '' }
    teams.push({ name, color: color || DEFAULTS.teams[teams.length % DEFAULTS.teams.length].color, icon: resolveIcon(t.icon, `"${name}"${via(i, 'icon')}`, teams.length, iconFiles, warnings) })
  })

  const music = resolveMusic(raw.music, where, warnings)

  return { title, roomCode, games, teams, music, iconFiles, warnings, file, envUsed: [...new Set(applied.from.values())] }
}

/**
 * music: { volume: 0–100, lobby / jeopardy / faceoff: a track or a list of tracks }. A track is
 * "carols" or "heroic" (built in), "off", an https:// URL, or a file in the music folder. Env
 * vars take a comma-separated list. Returns { volume: 0–1, scenes: { lobby: [track], … } } with
 * tracks as { kind: 'builtin', id } or { kind: 'file', src }.
 */
function resolveMusic(rawMusic, where, warnings) {
  const d = DEFAULTS.music
  const m = rawMusic === false || rawMusic === 'off' ? Object.fromEntries(MUSIC_SCENES.map(k => [k, 'off'])) : rawMusic && typeof rawMusic === 'object' ? rawMusic : {}
  if (rawMusic !== undefined && rawMusic !== false && rawMusic !== 'off' && (typeof rawMusic !== 'object' || Array.isArray(rawMusic))) warnings.push('music should be settings (volume, lobby, jeopardy, faceoff); using the defaults.')
  let volume = m.volume === undefined || m.volume === '' ? d.volume : Number(m.volume)
  if (!Number.isFinite(volume) || volume < 0 || volume > 100) { warnings.push(`${where('music.volume')} should be 0–100; using ${d.volume}.`); volume = d.volume }
  const scenes = {}
  for (const scene of MUSIC_SCENES) {
    let v = m[scene] === undefined || m[scene] === '' ? d[scene] : m[scene]
    if (typeof v === 'string') v = v.split(',')
    if (!Array.isArray(v)) { warnings.push(`${where(`music.${scene}`)} should be a track or a list of tracks; using ${d[scene].join(', ')}.`); v = d[scene] }
    const tracks = []
    for (const item of v.map(x => String(x ?? '').trim()).filter(Boolean)) {
      const k = item.toLowerCase()
      if (k === 'off' || k === 'none') continue
      if (BUILTIN_MUSIC.includes(k)) { tracks.push({ kind: 'builtin', id: k }); continue }
      const r = resolveAudio(item)
      if (r.error) warnings.push(`${where(`music.${scene}`)}: ${r.error}; skipped (built-in tracks: ${BUILTIN_MUSIC.join(', ')}).`)
      else if (r.src) tracks.push({ kind: 'file', src: r.src })
    }
    scenes[scene] = tracks
  }
  return { volume: volume / 100, scenes }
}

const describeTracks = tracks => (tracks.length ? tracks.map(t => (t.kind === 'builtin' ? t.id : decodeURIComponent(t.src.split('/').pop()))).join(', ') : 'off')

function isColor(c) {
  return /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(c) || /^(rgb|rgba|hsl|hsla|oklch|color-mix)\(.+\)$/i.test(c) || /^[a-z]{3,20}$/i.test(c)
}

function resolveIcon(rawIcon, label, n, iconFiles, warnings) {
  const ref = str(rawIcon, 500)
  if (!ref) return null
  if (/^https?:\/\//i.test(ref)) return ref
  const abs = path.resolve(REPO_ROOT, ref)
  if (!abs.startsWith(REPO_ROOT + path.sep)) { warnings.push(`Team ${label}: icon must be inside the repo or an https:// URL.`); return null }
  if (!IMAGE_RE.test(abs)) { warnings.push(`Team ${label}: icon "${ref}" isn't an image (svg, png, jpg, gif, webp).`); return null }
  if (!fs.existsSync(abs)) { warnings.push(`Team ${label}: icon file "${ref}" not found.`); return null }
  const served = `/team-icons/${n}-${path.basename(abs).replace(/[^\w.-]+/g, '_')}`
  iconFiles.set(served, abs)
  // the file's mtime busts browser caches when you swap the image under the same name
  return `${served}?v=${Math.floor(fs.statSync(abs).mtimeMs)}`
}

// `npm run config:check`: print what the server would use.
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    if (loadDotEnv()) console.log('Read .env')
    const c = loadConfig()
    console.log(`Config: ${path.relative(REPO_ROOT, c.file)}${c.envUsed.length ? `, overridden by env: ${c.envUsed.join(', ')}` : ''}`)
    console.log(`  title     ${c.title}`)
    console.log(`  roomCode  ${c.roomCode}`)
    for (const g of c.games) console.log(`  game      ${g.id}: "${g.title}"${g.enabled ? '' : ' (disabled)'}${g.sheetCsvUrl ? ' + Google Sheet' : ''}${g.wilds != null ? `, ${g.wilds} wilds` : ''}${g.cardsPerGame != null ? `, ${g.cardsPerGame || 'all'} cards per game` : ''}${g.matching ? `, ${g.matching} matching` : ''}${g.autoHost ? ', auto host' : ''}`)
    for (const t of c.teams) console.log(`  team      ${t.name} ${t.color}${t.icon ? `  icon ${t.icon.split('?')[0]}` : ''}`)
    console.log(`  music     volume ${Math.round(c.music.volume * 100)}; ${MUSIC_SCENES.map(k => `${k}: ${describeTracks(c.music.scenes[k])}`).join('; ')}`)
    if (c.warnings.length) { console.log('Warnings:'); for (const w of c.warnings) console.log(`  - ${w}`) } else console.log('No problems found.')
  } catch (e) {
    console.error(`FAIL: ${e.message}`)
    process.exit(1)
  }
}
