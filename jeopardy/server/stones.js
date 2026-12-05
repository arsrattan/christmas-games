// The six Infinity Stones. A stone tile on the board is a "Most likely to…" prompt: the room votes
// on one member of the picking team, and that person holds the stone. Its power is used later in
// Avengers: Civil War (the cup game) — see `power`.

export const STONES = {
  Space: { color: '#3b82f6', power: 'Teleport your remaining cups wherever you’d like.' },
  Mind: { color: '#f5c542', power: 'Coerce one player from the opposing team to join your team.' },
  Reality: { color: '#e0413a', power: 'Blindfold any player for five shots.' },
  Power: { color: '#9b5cf6', power: 'Call any cups not touching other cups islands — they count for triple cups.' },
  Time: { color: '#2fbf71', power: 'Put back 3 cups the opposing team has already made.' },
  Soul: { color: '#f2913d', power: 'Sacrifice a player you love on the opposing team: they take two shots at any point.' },
}

export const STONE_KEYS = Object.keys(STONES)

/** "mind", "Mind Stone", "MIND STONE (yellow)" → "Mind". Null if it isn't a stone. */
export function stoneKey(raw) {
  const w = String(raw || '').trim().toLowerCase().split(/[\s(]+/)[0]
  return STONE_KEYS.find(k => k.toLowerCase() === w) || null
}
