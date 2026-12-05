import React from 'react'

// The eight gem symbols: original geometric shapes, drawn as inline SVG. Every gem has its own
// silhouette AND its own hue (an Okabe-Ito-style palette tuned for a dark background), so they
// read across a room and for color-blind players: the shape alone is enough.

export const GEMS = {
  square:   { label: 'Square cut', color: '#f2a516' },
  marquise: { label: 'Marquise',   color: '#5cc3f5' },
  teardrop: { label: 'Teardrop',   color: '#3ed69e' },
  round:    { label: 'Round',      color: '#f5e44a' },
  hexagon:  { label: 'Hexagon',    color: '#4c86f0' },
  oval:     { label: 'Oval',       color: '#ff6a3d' },
  trillion: { label: 'Trillion',   color: '#e48ac2' },
  star:     { label: 'Star',       color: '#eef0f6' },
}

// Outline + an inner "table" facet for each cut (viewBox 0 0 100 100).
const SHAPES = {
  square: {
    outer: <rect x="12" y="12" width="76" height="76" rx="6" />,
    inner: <rect x="31" y="31" width="38" height="38" rx="2" />,
    facets: 'M12 12L31 31M88 12L69 31M88 88L69 69M12 88L31 69',
  },
  marquise: {
    outer: <path d="M50 4C76 26 76 74 50 96C24 74 24 26 50 4Z" />,
    inner: <path d="M50 26C61 38 61 62 50 74C39 62 39 38 50 26Z" />,
    facets: 'M50 4L50 26M50 96L50 74M31 50L41 50M69 50L59 50',
  },
  teardrop: {
    outer: <path d="M50 4C62 24 84 44 84 64A34 34 0 0 1 16 64C16 44 38 24 50 4Z" />,
    inner: <path d="M50 34C56 44 66 52 66 64A16 16 0 0 1 34 64C34 52 44 44 50 34Z" />,
    facets: 'M50 4L50 34M16 64L34 64M84 64L66 64M50 98L50 80',
  },
  round: {
    outer: <circle cx="50" cy="50" r="42" />,
    inner: <polygon points="50,28 66,34 72,50 66,66 50,72 34,66 28,50 34,34" />,
    facets: 'M50 8L50 28M92 50L72 50M50 92L50 72M8 50L28 50M20 20L34 34M80 20L66 34M80 80L66 66M20 80L34 66',
  },
  hexagon: {
    outer: <polygon points="50,5 89,27.5 89,72.5 50,95 11,72.5 11,27.5" />,
    inner: <polygon points="50,29 70,40.5 70,59.5 50,71 30,59.5 30,40.5" />,
    facets: 'M50 5L50 29M89 27.5L70 40.5M89 72.5L70 59.5M50 95L50 71M11 72.5L30 59.5M11 27.5L30 40.5',
  },
  oval: {
    outer: <ellipse cx="50" cy="50" rx="45" ry="31" />,
    inner: <ellipse cx="50" cy="50" rx="22" ry="13" />,
    facets: 'M5 50L28 50M95 50L72 50M50 19L50 37M50 81L50 63',
  },
  trillion: {
    outer: <path d="M50 6Q53 6 55 10L93 80Q95 86 89 88L11 88Q5 86 7 80L45 10Q47 6 50 6Z" />,
    inner: <polygon points="50,40 66,72 34,72" />,
    facets: 'M50 6L50 40M93 84L66 72M7 84L34 72',
  },
  star: {
    outer: <polygon points="50,4 61.8,35.5 95.6,36.9 69.1,57.8 78.2,90.3 50,71.6 21.8,90.3 30.9,57.8 4.4,36.9 38.2,35.5" />,
    inner: <polygon points="50,34 59,47 55,62 45,62 41,47" />,
    facets: 'M50 4L50 34M95.6 36.9L59 47M78.2 90.3L55 62M21.8 90.3L45 62M4.4 36.9L41 47',
  },
}

/** One gem. `size` is a CSS length or number (px). */
export function Gem({ symbol, size = 40, className = '', title }) {
  const shape = SHAPES[symbol]
  const info = GEMS[symbol]
  if (!shape) return null
  const s = typeof size === 'number' ? `${size}px` : size
  return (
    <svg
      className={`gem ${className}`}
      style={{ width: s, height: s, '--gem': info.color }}
      viewBox="0 0 100 100"
      role="img"
      aria-label={title || `${info.label} gem`}
    >
      <g fill={info.color} stroke="#08130e" strokeWidth="5" strokeLinejoin="round">{shape.outer}</g>
      <g fill="#ffffff" fillOpacity=".32" stroke="none">{shape.inner}</g>
      <path d={shape.facets} stroke="#08130e" strokeOpacity=".45" strokeWidth="2.5" fill="none" strokeLinecap="round" />
      <g fill="none" stroke="#ffffff" strokeOpacity=".75" strokeWidth="2" strokeLinejoin="round">{shape.outer}</g>
    </svg>
  )
}

/** The active wild card: its two symbols count as a match. */
export function WildPair({ symbols, size = 40, className = '' }) {
  if (!symbols) return null
  return (
    <span className={`wild-pair ${className}`} aria-label={`Wild: ${GEMS[symbols[0]].label} matches ${GEMS[symbols[1]].label}`}>
      <Gem symbol={symbols[0]} size={size} />
      <span className="wild-arrows" aria-hidden="true">⇄</span>
      <Gem symbol={symbols[1]} size={size} />
    </span>
  )
}
