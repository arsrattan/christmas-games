// Seeded randomness so the smoke test (and a rehearsal) can replay the same deck: SEED=42.

/** mulberry32: tiny, fast, good enough for shuffling cards. Returns () => [0, 1). */
export function makeRng(seed) {
  let a = hashSeed(seed) >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function hashSeed(seed) {
  if (seed == null || seed === '') return (Math.random() * 2 ** 32) >>> 0
  const n = Number(seed)
  if (Number.isInteger(n)) return n
  let h = 2166136261
  for (const ch of String(seed)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619)
  return h
}

/** Fisher–Yates, in place. */
export function shuffle(arr, rng) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[arr[i], arr[j]] = [arr[j], arr[i]]
  }
  return arr
}
