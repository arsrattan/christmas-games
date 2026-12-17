// The character cards dealt at the door (assets/print/cvs_prints/01–13), as data, so every
// party app can say "Anmol · Spider-Man · Avengers" after one pick. Source of truth for the
// card text is assets/print/build_prints.py (CHARS, CORE_SET, EXTRA_SET); `npm run heroes:check`
// fails if this list drifts from it. Only the 13 printed cards are here.

/** Faction colors match the seeded Jeopardy teams (jeopardy/server/room.js DEFAULT_TEAMS). */
export const FACTIONS = {
  Avengers: '#d0433b',
  'X-Men': '#e7b93c',
  'Fantastic Four': '#4a9fe8',
}

/** In card-deal order: the 11 core cards, then the 2 extras. */
export const HEROES = [
  { id: 'iron-man', name: 'Iron Man', real: 'Tony Stark', faction: 'Avengers', side: 'Iron Man', power: 'The Snap', powerText: "After the final turn, swap your gift with anyone's, as long as it isn't frozen.", extra: false },
  { id: 'spider-man', name: 'Spider-Man', real: 'Peter Parker', faction: 'Avengers', side: 'Iron Man', power: 'Web-Sling', powerText: 'Steal a gift. The person you took it from has to open a new gift instead of stealing.', extra: false },
  { id: 'captain-america', name: 'Captain America', real: 'Steve Rogers', faction: 'Avengers', side: 'Cap', power: 'Shield', powerText: 'Block one steal of your gift. The thief has to pick a different move.', extra: false },
  { id: 'thor', name: 'Thor', real: 'Odinson', faction: 'Avengers', side: 'Cap', power: 'Bifrost', powerText: 'Beam out of a bad gift: send yours back to the pile, opened, and unwrap a new one.', extra: false },
  { id: 'wolverine', name: 'Wolverine', real: 'Logan', faction: 'X-Men', side: 'Cap', power: 'Healing Factor', powerText: 'Steal your gift right back, ignoring the no-steal-back rule.', extra: false },
  { id: 'professor-x', name: 'Professor X', real: 'Charles Xavier', faction: 'X-Men', side: 'Iron Man', power: 'Telepathy', powerText: 'Peek inside up to two unopened gifts before choosing.', extra: false },
  { id: 'phoenix', name: 'Phoenix', real: 'Jean Grey', faction: 'X-Men', side: 'Iron Man', power: 'Dark Phoenix Rising', powerText: "Once your gift has been stolen, take any gift, frozen included.", extra: false },
  { id: 'cyclops', name: 'Cyclops', real: 'Scott Summers', faction: 'X-Men', side: 'Cap', power: 'Optic Blast', powerText: 'Blast open two unopened gifts. Keep the one you want; the other goes back to the pile, opened.', extra: false },
  { id: 'the-thing', name: 'The Thing', real: 'Ben Grimm', faction: 'Fantastic Four', side: 'Cap', power: "Clobberin' Time", powerText: 'Make one steal nothing can block, and that gift can\'t be stolen from you until your next turn.', extra: false },
  { id: 'human-torch', name: 'Human Torch', real: 'Johnny Storm', faction: 'Fantastic Four', side: 'Cap', power: 'Flame On', powerText: 'Make your gift too hot to touch: it freezes instantly, even with fewer than 3 steals.', extra: false },
  { id: 'mr-fantastic', name: 'Mr. Fantastic', real: 'Reed Richards', faction: 'Fantastic Four', side: 'Iron Man', power: 'Elastic Reach', powerText: 'Steal a frozen gift.', extra: false },
  { id: 'invisible-woman', name: 'Invisible Woman', real: 'Sue Storm', faction: 'Fantastic Four', side: 'Iron Man', power: 'Vanish', powerText: "Your gift can't be stolen for the next 5 turns. Use it any time, even to cancel a steal of your gift.", extra: true },
  { id: 'gambit', name: 'Gambit', real: 'Remy LeBeau', faction: 'X-Men', side: 'Iron Man', power: 'Charged Card', powerText: 'Challenge any player to a high-card draw. Win and you swap gifts; lose and you keep yours.', extra: true },
]

const BY_ID = new Map(HEROES.map(h => [h.id, h]))

/** Hero for an id, or null. */
export const heroById = id => (id ? BY_ID.get(String(id)) || null : null)

/** Normalize a client-supplied hero id: '' / null / undefined → null; unknown → undefined (an error). */
export function cleanHeroId(raw) {
  if (raw == null || raw === '') return null
  return BY_ID.has(String(raw)) ? String(raw) : undefined
}

/** Short label for screens: "Spider-Man", or '' for no card. */
export const heroLabel = id => heroById(id)?.name || ''
