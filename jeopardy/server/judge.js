// Answer judge for the auto host. A typed or spoken answer is checked in two steps:
//   1. a fast local match (normalized text, "what is" optional, small typos forgiven), then
//   2. if that isn't a clear yes, the Claude API decides (lenient on spelling, transliteration,
//      partial titles and filler words). Without ANTHROPIC_API_KEY, or if the call fails or
//      times out, step 1's verdict stands.
// Returns { correct: boolean, how: 'match' | 'claude' | 'fallback', note?: string }.

const API_URL = 'https://api.anthropic.com/v1/messages'
const TIMEOUT_MS = 7000

const STRIP = /^(what|who|where|when)\s+(is|are|was|were)\s+|^(it'?s|its|is it|i think|um+|uh+)\s+/i

/** lowercase, accents off, punctuation and "What is / the / a" stripped, spaces collapsed */
export function normalize(s) {
  let t = String(s ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  t = t.replace(/\(.*?\)/g, ' ').replace(/[“”"'’`!?.,:;*\-–—_/\\]+/g, ' ').replace(/\s+/g, ' ').trim()
  for (let i = 0; i < 3; i++) t = t.replace(STRIP, '').trim()
  t = t.replace(/^(the|a|an)\s+/, '').trim()
  return t
}

function levenshtein(a, b) {
  if (a === b) return 0
  const m = a.length, n = b.length
  if (!m) return n
  if (!n) return m
  let prev = Array.from({ length: n + 1 }, (_, j) => j)
  for (let i = 1; i <= m; i++) {
    const cur = [i]
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    prev = cur
  }
  return prev[n]
}

/** Every acceptable form of the official answer: the whole thing, plus parts split on " or " / "/". */
function forms(answer) {
  const base = normalize(answer)
  const parts = String(answer || '').split(/\s+or\s+|\//i).map(normalize).filter(Boolean)
  return [...new Set([base, ...parts].filter(Boolean))]
}

/** Local verdict: 'yes' (clearly right), 'no' (clearly wrong) or 'maybe' (ask Claude). */
export function localMatch(answer, given) {
  const g = normalize(given)
  if (!g) return 'no'
  for (const f of forms(answer)) {
    if (g === f) return 'yes'
    const dist = levenshtein(g, f)
    if (dist <= Math.max(1, Math.floor(f.length * 0.15))) return 'yes'
    if (f.length >= 4 && (g.includes(f) || (f.includes(g) && g.length >= Math.max(4, f.length * 0.6)))) return 'yes'
  }
  return 'maybe'
}

async function askClaude({ question, answer, category, given }) {
  const key = process.env.ANTHROPIC_API_KEY
  if (!key) return null
  const model = process.env.JUDGE_MODEL || 'claude-haiku-5-5'
  const system = 'You judge answers in a family party trivia game. Be lenient like a friendly host: accept misspellings, ' +
    'phonetic or transliterated spellings (Hindi film titles especially), missing "What is", missing articles, nicknames, ' +
    'and partial titles that clearly identify the right thing. Reject answers that name a different thing. ' +
    'Reply with only JSON: {"correct": true} or {"correct": false}.'
  const user = `Category: ${category}\nClue: ${question}\nOfficial answer: ${answer}\nPlayer's answer (may be speech-to-text): ${given}`
  const ctl = new AbortController()
  const t = setTimeout(() => ctl.abort(), TIMEOUT_MS)
  try {
    const res = await fetch(API_URL, {
      method: 'POST',
      signal: ctl.signal,
      headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({ model, max_tokens: 20, system, messages: [{ role: 'user', content: user }] }),
    })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const data = await res.json()
    const text = (data.content || []).map(c => c.text || '').join('')
    const m = text.match(/"correct"\s*:\s*(true|false)/i)
    if (!m) throw new Error(`unexpected reply: ${text.slice(0, 80)}`)
    return m[1].toLowerCase() === 'true'
  } catch (e) {
    console.error('[judge] Claude call failed:', e?.name === 'AbortError' ? 'timed out' : e?.message || e)
    return null
  } finally {
    clearTimeout(t)
  }
}

/** Judge one answer. Never throws. */
export async function judgeAnswer({ question, answer, category, given }) {
  const local = localMatch(answer, given)
  if (local === 'yes') return { correct: true, how: 'match' }
  if (!normalize(given)) return { correct: false, how: 'match', note: 'no answer' }
  const verdict = await askClaude({ question, answer, category, given })
  if (verdict == null) return { correct: false, how: 'fallback' }
  return { correct: verdict, how: 'claude' }
}
