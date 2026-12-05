// Loads party.config.yaml (see the comments in that file). Never throws for a bad value: it
// falls back to the default and records a warning that the GM console and the server log show.
// Only a file that isn't valid YAML at all stops the server, with the line number.
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import YAML from 'yaml'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
export const REPO_ROOT = path.resolve(__dirname, '..', '..')
const IMAGE_RE = /\.(svg|png|jpe?g|gif|webp|avif)$/i

export const GAME_IDS = ['jeopardy', 'faceoff']
const DEFAULTS = {
  title: 'Avengers: Merry Doomsday',
  roomCode: 'DOOM',
  games: {
    jeopardy: { title: 'MCU Jeopardy', enabled: true, sheetCsvUrl: '' },
    faceoff: { title: 'Multiverse Face-Off', enabled: true, sheetCsvUrl: '', wilds: 6 },
  },
  teams: [
    { name: 'Avengers', color: '#d0433b' },
    { name: 'X-Men', color: '#e7b93c' },
    { name: 'Fantastic Four', color: '#4a9fe8' },
  ],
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
export function loadConfig(file = configFile()) {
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
    warnings.push(`No ${path.relative(REPO_ROOT, file)}; using the built-in defaults.`)
  }

  const title = str(raw.title, 60) || DEFAULTS.title

  let roomCode = str(process.env.ROOM_CODE || raw.roomCode, 20).toUpperCase().replace(/\s+/g, '')
  if (!/^[A-Z0-9]{2,8}$/.test(roomCode)) {
    if (roomCode) warnings.push(`roomCode "${roomCode}" should be 2–8 letters or numbers; using ${DEFAULTS.roomCode}.`)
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
      warnings.push(`games.${id}.sheetCsvUrl should start with https://; ignoring it.`)
      out.sheetCsvUrl = ''
    }
    if (id === 'faceoff') {
      const w = g.wilds === undefined ? d.wilds : Number(g.wilds)
      out.wilds = Number.isInteger(w) && w >= 0 && w <= 12 ? w : d.wilds
      if (out.wilds !== w) warnings.push(`games.faceoff.wilds should be a whole number 0–12; using ${d.wilds}.`)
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
  rawTeams.forEach((t, i) => {
    const name = str(t?.name, 24)
    if (!name) return warnings.push(`teams #${i + 1} has no name; skipped.`)
    if (seen.has(name.toLowerCase())) return warnings.push(`Team "${name}" is listed twice; kept the first.`)
    seen.add(name.toLowerCase())
    let color = str(t.color, 40)
    if (color && !isColor(color)) { warnings.push(`Team "${name}": "${color}" isn't a color; using the default.`); color = '' }
    teams.push({ name, color: color || DEFAULTS.teams[teams.length % DEFAULTS.teams.length].color, icon: resolveIcon(t.icon, name, teams.length, iconFiles, warnings) })
  })

  return { title, roomCode, games, teams, iconFiles, warnings, file }
}

function isColor(c) {
  return /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(c) || /^(rgb|rgba|hsl|hsla|oklch|color-mix)\(.+\)$/i.test(c) || /^[a-z]{3,20}$/i.test(c)
}

function resolveIcon(rawIcon, team, n, iconFiles, warnings) {
  const ref = str(rawIcon, 500)
  if (!ref) return null
  if (/^https?:\/\//i.test(ref)) return ref
  const abs = path.resolve(REPO_ROOT, ref)
  if (!abs.startsWith(REPO_ROOT + path.sep)) { warnings.push(`Team "${team}": icon must be inside the repo or an https:// URL.`); return null }
  if (!IMAGE_RE.test(abs)) { warnings.push(`Team "${team}": icon "${ref}" isn't an image (svg, png, jpg, gif, webp).`); return null }
  if (!fs.existsSync(abs)) { warnings.push(`Team "${team}": icon file "${ref}" not found.`); return null }
  const served = `/team-icons/${n}-${path.basename(abs).replace(/[^\w.-]+/g, '_')}`
  iconFiles.set(served, abs)
  // the file's mtime busts browser caches when you swap the image under the same name
  return `${served}?v=${Math.floor(fs.statSync(abs).mtimeMs)}`
}

// `npm run config:check`: print what the server would use.
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const c = loadConfig()
    console.log(`Config: ${path.relative(REPO_ROOT, c.file)}`)
    console.log(`  title     ${c.title}`)
    console.log(`  roomCode  ${c.roomCode}`)
    for (const g of c.games) console.log(`  game      ${g.id}: "${g.title}"${g.enabled ? '' : ' (disabled)'}${g.sheetCsvUrl ? ' + Google Sheet' : ''}${g.wilds != null ? `, ${g.wilds} wilds` : ''}`)
    for (const t of c.teams) console.log(`  team      ${t.name} ${t.color}${t.icon ? `  icon ${t.icon.split('?')[0]}` : ''}`)
    if (c.warnings.length) { console.log('Warnings:'); for (const w of c.warnings) console.log(`  - ${w}`) } else console.log('No problems found.')
  } catch (e) {
    console.error(`FAIL: ${e.message}`)
    process.exit(1)
  }
}
