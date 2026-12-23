import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { stoneKey, STONE_KEYS } from './stones.js'
import { resolveAudio } from '../../shared/media-files.js'

// Question board loader. The board is a CSV (local file or a Google Sheet CSV export), either
//   category,value,question,answer,stone,daily_double,audio (one row per clue), or
//   the Google Form responses layout                        (one row per person — see formToRows)
// See jeopardy/README.md → "Questions CSV format". Nothing here ever throws to the
// caller: problems come back as a human-readable `error` string next to whatever loaded.

const __dirname = path.dirname(fileURLToPath(import.meta.url))
export const REPO_ROOT = path.resolve(__dirname, '..', '..')
export const MAX_CATEGORIES = 12
export const SLOTS = 5
const FETCH_TIMEOUT_MS = 10_000

/** RFC 4180-ish CSV → array of rows (arrays of strings). Handles quotes, "" escapes,
 *  commas/newlines inside quotes, CRLF/LF/CR line endings and a leading BOM. */
export function parseCSV(text) {
  const src = String(text ?? '').replace(/^﻿/, '')
  const rows = []
  let row = []
  let field = ''
  let inQuotes = false
  let i = 0
  const endField = () => { row.push(field); field = '' }
  const endRow = () => { endField(); rows.push(row); row = [] }
  while (i < src.length) {
    const ch = src[i]
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') { field += '"'; i += 2; continue }
        inQuotes = false; i++; continue
      }
      field += ch; i++; continue
    }
    if (ch === '"') { inQuotes = true; i++; continue }
    if (ch === ',') { endField(); i++; continue }
    if (ch === '\r') { endRow(); i += src[i + 1] === '\n' ? 2 : 1; continue }
    if (ch === '\n') { endRow(); i++; continue }
    field += ch; i++
  }
  // last row (no trailing newline) — skip the phantom empty row after a final newline
  if (field !== '' || row.length) endRow()
  return rows
}

const TRUTHY = new Set(['yes', 'y', 'true', '1', 'x'])
const normHeader = h => String(h || '').trim().toLowerCase().replace(/[\s-]+/g, '_')
const HEADER_ALIASES = { most_likely: 'prompt', most_likely_to: 'prompt', vote: 'prompt', dailydouble: 'daily_double', dd: 'daily_double', clue: 'question', song: 'audio', clip: 'audio', tune: 'audio', audio_url: 'audio', audiourl: 'audio' }

/**
 * Validate parsed rows into { categories, warnings }.
 * categories: [{ name, clues: [{ value, question, answer, dailyDouble }] }] — first-seen order,
 * at most MAX_CATEGORIES categories × 5 clues, clues sorted by value.
 */
export function buildBoard(rows) {
  const warnings = []
  if (!rows.length) return { categories: [], warnings: ['The questions sheet is empty.'] }
  const header = rows[0].map(h => { const n = normHeader(h); return HEADER_ALIASES[n] || n })
  const col = name => header.indexOf(name)
  const need = ['category', 'value', 'question', 'answer']
  const missing = need.filter(n => col(n) < 0)
  if (missing.length) {
    return {
      categories: [],
      warnings: [`The header row is missing column(s): ${missing.join(', ')}. Expected: category,value,question,answer,stone,daily_double`],
    }
  }
  const ci = col('category'), vi = col('value'), qi = col('question'), ai = col('answer'), di = col('daily_double'), si = col('stone'), ui = col('audio'), pi = col('prompt')
  const usedStones = new Set()
  const byKey = new Map() // lowercased name -> { name, clues }
  const order = []
  const droppedCats = new Set()
  for (let r = 1; r < rows.length; r++) {
    const cells = rows[r]
    if (cells.every(c => !String(c).trim())) continue // blank row
    const line = r + 1
    const get = i => (i >= 0 ? String(cells[i] ?? '').trim() : '')
    const category = get(ci)
    const rawValue = get(vi)
    const question = get(qi)
    const answer = get(ai)
    if (!category) { warnings.push(`Row ${line}: no category — skipped.`); continue }
    const value = Number(rawValue.replace(/[$,\s]/g, ''))
    if (!Number.isFinite(value) || value <= 0 || !Number.isInteger(value)) {
      warnings.push(`Row ${line} (${category}): value "${rawValue}" isn't a whole number like 100–500 — skipped.`)
      continue
    }
    if (!question) { warnings.push(`Row ${line} (${category} ${value}): no question — skipped.`); continue }
    const rawStone = get(si)
    const stone = rawStone ? stoneKey(rawStone) : null
    if (rawStone && !stone) {
      warnings.push(`Row ${line} (${category} ${value}): "${rawStone}" isn't an Infinity Stone (${STONE_KEYS.join(', ')}) — played as a normal clue.`)
    }
    if (stone && usedStones.has(stone)) warnings.push(`Row ${line}: the ${stone} Stone appears twice — the second holder would replace the first.`)
    if (stone) usedStones.add(stone)
    if (!answer && !stone) { warnings.push(`Row ${line} (${category} ${value}): no answer — skipped.`); continue }
    const clip = resolveAudio(get(ui))
    if (clip.error) warnings.push(`Row ${line} (${category} ${value}): audio ${clip.error}; the GM plays it by hand.`)
    const key = category.toLowerCase()
    if (!byKey.has(key)) {
      if (order.length >= MAX_CATEGORIES) { droppedCats.add(category); continue }
      const c = { name: category, clues: [] }
      byKey.set(key, c)
      order.push(c)
    }
    const prompt = stone ? get(pi) : ''
    if (prompt && !answer) { warnings.push(`Row ${line} (${category} ${value}): a stone tile with a prompt needs a trivia answer — skipped.`); continue }
    byKey.get(key).clues.push({ value, question, answer: answer || 'Room vote', stone, prompt: prompt || null, dailyDouble: !stone && TRUTHY.has(get(di).toLowerCase()), audio: clip.src || null })
  }
  if (droppedCats.size) {
    warnings.push(`Only ${MAX_CATEGORIES} categories fit on the board — ignored: ${[...droppedCats].join(', ')}.`)
  }
  for (const c of order) {
    c.clues.sort((a, b) => a.value - b.value)
    if (c.clues.length > SLOTS) {
      const extra = c.clues.splice(SLOTS)
      warnings.push(`${c.name}: only ${SLOTS} clues fit — ignored the ${extra.map(x => x.value).join(', ')} clue(s).`)
    }
    if (c.clues.length < SLOTS) warnings.push(`${c.name}: only ${c.clues.length} clue(s) — the empty cells start as done.`)
  }
  if (!order.length) warnings.push('No usable questions found.')
  return { categories: order, warnings }
}

/**
 * Google Form responses layout → board rows. One row per person:
 *   Timestamp, Email Address, Who are you?, $100 Question, $100 Answer, … $500 Answer
 * The person becomes the category. Timestamp/email columns are ignored (never stored).
 * If someone submitted twice, their latest row wins. Returns null if `rows` isn't this layout.
 */
export function formToRows(rows) {
  if (!rows.length) return null
  const header = rows[0].map(h => String(h || '').trim().toLowerCase())
  if (header.some(h => normHeader(h) === 'category')) return null
  const nameCol = header.findIndex(h => /^who are you\??$|^(your )?name$/.test(h))
  const pairs = [] // { value, q, a }
  header.forEach((h, i) => {
    const m = h.match(/^\$?\s*([\d,]+)\s*question$/)
    if (!m) return
    const value = m[1].replace(/,/g, '')
    const a = header.findIndex(x => new RegExp(`^\\$?\\s*${m[1]}\\s*answer$`).test(x))
    if (a >= 0) pairs.push({ value, q: i, a })
  })
  if (nameCol < 0 || !pairs.length) return null
  const latest = new Map() // lowercased name -> cells (insertion order = first seen)
  for (const cells of rows.slice(1)) {
    const name = String(cells[nameCol] ?? '').trim()
    if (!name) continue
    latest.set(name.toLowerCase(), { name, cells })
  }
  const out = [['category', 'value', 'question', 'answer']]
  for (const { name, cells } of latest.values()) {
    for (const p of pairs) out.push([name, p.value, String(cells[p.q] ?? '').trim(), String(cells[p.a] ?? '').trim()])
  }
  return out
}

export function parseQuestions(text) {
  const rows = parseCSV(text)
  return buildBoard(formToRows(rows) || rows)
}

async function fetchSheet(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS), redirect: 'follow' })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const text = await res.text()
  if (/^\s*</.test(text)) {
    throw new Error('it returned a web page, not CSV — share the sheet as "Anyone with the link" or use File → Share → Publish to web → CSV')
  }
  return text
}

export function questionsFile(csv) {
  return path.resolve(REPO_ROOT, csv || process.env.QUESTIONS_CSV || path.join('jeopardy', 'content', 'questions.csv'))
}

/**
 * Load the board: the sheet first (if set), else / on failure the CSV file.
 * sheetUrl / questionsCsv default to SHEET_CSV_URL / QUESTIONS_CSV; sheetUrl '' means no sheet.
 * Returns { categories, source: 'sheet' | 'file', error: string | null }. Never throws.
 */
export async function loadQuestions({ sheetUrl, questionsCsv } = {}) {
  const notes = []
  const url = String(sheetUrl ?? process.env.SHEET_CSV_URL ?? '').trim()
  if (url) {
    try {
      const { categories, warnings } = parseQuestions(await fetchSheet(url))
      if (categories.length) {
        return { categories, source: 'sheet', error: warnings.length ? warnings.join(' ') : null }
      }
      notes.push(`Google Sheet had no usable questions (${warnings.join(' ')}) — using the file instead.`)
    } catch (e) {
      const why = e?.name === 'TimeoutError' || e?.name === 'AbortError' ? 'timed out after 10s' : (e?.message || String(e))
      notes.push(`Couldn't load the Google Sheet (${why}) — using the file instead.`)
    }
  }
  const file = questionsFile(questionsCsv)
  try {
    const { categories, warnings } = parseQuestions(fs.readFileSync(file, 'utf8'))
    const all = [...notes, ...warnings]
    return { categories, source: 'file', error: all.length ? all.join(' ') : null }
  } catch (e) {
    notes.push(`Couldn't read the questions file ${path.relative(REPO_ROOT, file) || file} (${e?.code === 'ENOENT' ? 'not found' : e?.message || e}).`)
    return { categories: [], source: 'file', error: notes.join(' ') }
  }
}
