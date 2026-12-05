import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { symbolKey, SYMBOLS } from './symbols.js'

// Category-card loader. cards.csv (or a published Google Sheet CSV) with the header
//   category,symbol
// `symbol` is optional; blanks are filled round-robin when the deck is built so every symbol
// shows up about equally. Nothing here throws: problems come back as a readable `error`.

const __dirname = path.dirname(fileURLToPath(import.meta.url))
export const REPO_ROOT = path.resolve(__dirname, '..', '..')
const FETCH_TIMEOUT_MS = 10_000
const CATEGORY_MAX = 60
const CARD_LIMIT = 400

/** RFC 4180-ish CSV → rows of strings (quotes, "" escapes, embedded commas/newlines, CRLF, BOM). */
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
  if (field !== '' || row.length) endRow()
  return rows
}

/** Rows → { cards: [{ category, symbol|null }], warnings }. Duplicate categories are dropped. */
export function buildCards(rows) {
  const warnings = []
  if (!rows.length) return { cards: [], warnings: ['The cards sheet is empty.'] }
  const header = rows[0].map(h => String(h || '').trim().toLowerCase())
  let ci = header.indexOf('category')
  let si = header.indexOf('symbol')
  let start = 1
  if (ci < 0) {
    // No header row: treat column A as the category and column B as the symbol.
    ci = 0; si = 1; start = 0
    warnings.push('No "category,symbol" header row: reading column A as the category.')
  }
  const seen = new Set()
  const cards = []
  for (let r = start; r < rows.length; r++) {
    const cells = rows[r]
    const category = String(cells[ci] ?? '').trim().replace(/\s+/g, ' ')
    if (!category) continue
    const line = r + 1
    if (category.length > CATEGORY_MAX) {
      warnings.push(`Row ${line}: "${category.slice(0, 30)}…" is over ${CATEGORY_MAX} characters, skipped.`)
      continue
    }
    const key = category.toLowerCase()
    if (seen.has(key)) { warnings.push(`Row ${line}: "${category}" is a duplicate, skipped.`); continue }
    const rawSym = si >= 0 ? String(cells[si] ?? '').trim() : ''
    const symbol = rawSym ? symbolKey(rawSym) : null
    if (rawSym && !symbol) warnings.push(`Row ${line}: "${rawSym}" isn't a symbol (${SYMBOLS.join(', ')}), assigned automatically.`)
    if (cards.length >= CARD_LIMIT) { warnings.push(`Only the first ${CARD_LIMIT} cards are used.`); break }
    seen.add(key)
    cards.push({ category, symbol })
  }
  if (cards.length < 8) warnings.push(`Only ${cards.length} usable card(s); the game needs at least 8.`)
  return { cards, warnings }
}

export const parseCards = text => buildCards(parseCSV(text))

async function fetchSheet(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS), redirect: 'follow' })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const text = await res.text()
  if (/^\s*</.test(text)) {
    throw new Error('it returned a web page, not CSV: use File → Share → Publish to web → CSV')
  }
  return text
}

export function cardsFile(csv = process.env.CARDS_CSV) {
  return path.resolve(REPO_ROOT, csv || path.join('faceoff', 'content', 'cards.csv'))
}

/**
 * The sheet first (if set), else / on failure the CSV file. Defaults: SHEET_CSV_URL, CARDS_CSV.
 * An explicit sheetUrl '' means "no sheet". Relative cardsCsv paths resolve from the repo root.
 * Returns { cards, source: 'sheet' | 'file', error: string | null }. Never throws.
 */
export async function loadCards({ sheetUrl = process.env.SHEET_CSV_URL, cardsCsv = process.env.CARDS_CSV } = {}) {
  const notes = []
  const url = (sheetUrl || '').trim()
  if (url) {
    try {
      const { cards, warnings } = parseCards(await fetchSheet(url))
      if (cards.length >= 8) return { cards, source: 'sheet', error: warnings.length ? warnings.join(' ') : null }
      notes.push(`Google Sheet had too few usable cards (${warnings.join(' ')}), using the file instead.`)
    } catch (e) {
      const why = e?.name === 'TimeoutError' || e?.name === 'AbortError' ? 'timed out after 10s' : (e?.message || String(e))
      notes.push(`Couldn't load the Google Sheet (${why}), using the file instead.`)
    }
  }
  const file = cardsFile(cardsCsv)
  try {
    const { cards, warnings } = parseCards(fs.readFileSync(file, 'utf8'))
    const all = [...notes, ...warnings]
    return { cards, source: 'file', error: all.length ? all.join(' ') : null }
  } catch (e) {
    notes.push(`Couldn't read the cards file ${path.relative(REPO_ROOT, file) || file} (${e?.code === 'ENOENT' ? 'not found' : e?.message || e}).`)
    return { cards: [], source: 'file', error: notes.join(' ') }
  }
}
