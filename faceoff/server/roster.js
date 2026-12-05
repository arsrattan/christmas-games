// Tonight's roster, imported from the Jeopardy server (ROSTER_URL = its base URL). Everyone who
// logged in there (name + character card) can join Face-Off with one tap and keeps the same
// player id; their heroes stay reserved for them. Without ROSTER_URL this is a no-op.
// Never throws: a failed fetch keeps the last good roster and reports `error`.
import { cleanHeroId } from '../../shared/heroes.js'

const TIMEOUT_MS = 5000
const EVERY_MS = 20_000

export class RosterImport {
  constructor(url) {
    this.url = String(url || '').trim().replace(/\/+$/, '')
    this.entries = new Map() // id -> { id, name, heroId }
    this.updatedAt = null
    this.error = null
    this.inflight = null
    this.onChange = null
  }

  get enabled() { return !!this.url }

  /** Fetch now (deduped). Resolves when done; never rejects. */
  refresh() {
    if (!this.enabled) return Promise.resolve()
    this.inflight ??= (async () => {
      try {
        const res = await fetch(`${this.url}/api/roster`, { signal: AbortSignal.timeout(TIMEOUT_MS) })
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        const j = await res.json()
        if (!j || !Array.isArray(j.players)) throw new Error('not a roster')
        const next = new Map()
        for (const p of j.players) {
          if (!p || typeof p.id !== 'string' || typeof p.name !== 'string' || !p.name.trim()) continue
          const heroId = cleanHeroId(p.heroId)
          next.set(p.id, { id: p.id, name: p.name.trim().slice(0, 20), heroId: heroId || null })
        }
        const changed = JSON.stringify([...next.values()]) !== JSON.stringify([...this.entries.values()])
        this.entries = next
        this.updatedAt = Date.now()
        const hadError = !!this.error
        this.error = null
        if (changed || hadError) this.onChange?.()
      } catch (e) {
        const why = e?.name === 'TimeoutError' || e?.name === 'AbortError' ? 'timed out' : (e?.message || String(e))
        const msg = `Couldn't reach the Jeopardy roster at ${this.url} (${why})`
        if (msg !== this.error) { this.error = msg; console.error(`[roster] ${msg}`); this.onChange?.() }
      } finally {
        this.inflight = null
      }
    })()
    return this.inflight
  }

  /** Refresh if the last good fetch is older than `ms`; wait at most `maxWaitMs` for it. */
  refreshIfStale(ms = 5000, maxWaitMs = TIMEOUT_MS) {
    if (!this.enabled || (this.updatedAt && Date.now() - this.updatedAt <= ms)) return Promise.resolve()
    return Promise.race([this.refresh(), new Promise(r => setTimeout(r, maxWaitMs))])
  }

  start() {
    if (!this.enabled) return
    this.refresh()
    setInterval(() => this.refresh(), EVERY_MS).unref?.()
  }

  status() {
    return { enabled: this.enabled, count: this.entries.size, updatedAt: this.updatedAt, error: this.error }
  }
}
