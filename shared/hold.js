// How long a mechanic's pop-up card stays up. While it's up, the players' game buttons (buzz,
// flip, "they got me") wait, so everyone gets to read it. INTRO_MS overrides it (tests use a short one).
export function introMs() {
  const n = Number(globalThis.process?.env?.INTRO_MS)
  return Number.isFinite(n) && n >= 0 && globalThis.process.env.INTRO_MS !== '' ? n : 8000
}

/** Server: a fresh intro { id, key, until }. */
export function makeIntro(id, runId) {
  return { id, key: `${runId || 'g'}:${id}`, until: Date.now() + introMs() }
}

/** Server: ms until the card closes (0 when there's none). */
export function holdLeft(intro) {
  return intro?.until ? Math.max(0, intro.until - Date.now()) : 0
}

/** Server: what clients see, or null once the card has closed. */
export function publicIntro(intro) {
  const msLeft = holdLeft(intro)
  return msLeft > 0 ? { id: intro.id, key: intro.key, msLeft } : null
}

export const waitText = ms => `Read the card first: ${Math.ceil(ms / 1000)}s`
