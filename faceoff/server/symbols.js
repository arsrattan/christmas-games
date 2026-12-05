// The eight gem symbols. Shapes and colors live in the client (client/src/Gem.jsx); the server
// only needs the ids. Order matters: round-robin assignment walks this list.
export const SYMBOLS = ['square', 'marquise', 'teardrop', 'round', 'hexagon', 'oval', 'trillion', 'star']

const ALIASES = {
  square: 'square', 'square cut': 'square', princess: 'square',
  marquise: 'marquise', navette: 'marquise',
  teardrop: 'teardrop', pear: 'teardrop', drop: 'teardrop',
  round: 'round', circle: 'round', brilliant: 'round',
  hexagon: 'hexagon', hex: 'hexagon',
  oval: 'oval',
  trillion: 'trillion', triangle: 'trillion', trillian: 'trillion',
  star: 'star',
}

/** Normalize a symbol cell ("Square cut", "triangle") to an id, or null. */
export function symbolKey(raw) {
  return ALIASES[String(raw || '').trim().toLowerCase().replace(/\s+/g, ' ')] || null
}
