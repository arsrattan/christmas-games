// The six Infinity Stones. A stone tile on the board is a "Most likely to…" prompt: the room votes
// on one member of the picking team, and that person holds the stone. Its power is used later in
// Avengers: Civil War (the cup game) — see `power`.

export const STONES = {
  Space: { color: '#3b82f6', power: 'Before any shot, re-rack up to two of your opponent’s remaining cups however you want.' },
  Mind: { color: '#f5c542', power: 'Pull one opponent onto your side for three turns. Every turn they don’t make a cup, they take a shot.' },
  Reality: { color: '#e0413a', power: 'The opposing shooter throws with one arm behind their back for their next three throws.' },
  Power: { color: '#9b5cf6', power: 'The opposing team drinks double for one made cup.' },
  Time: { color: '#2fbf71', power: 'Republican holder: put back two of your cups that were made. Democrat holder: whoever drank last on the other side drinks it again.' },
  Soul: { color: '#f2913d', power: 'Name a player you love on the opposing team: they take two shots.' },
}

export const STONE_KEYS = Object.keys(STONES)

/** "mind", "Mind Stone", "MIND STONE (yellow)" → "Mind". Null if it isn't a stone. */
export function stoneKey(raw) {
  const w = String(raw || '').trim().toLowerCase().split(/[\s(]+/)[0]
  return STONE_KEYS.find(k => k.toLowerCase() === w) || null
}
