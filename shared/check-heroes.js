// Fails if shared/heroes.js has drifted from the printed cards in assets/print/build_prints.py.
// Usage: npm run heroes:check
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { HEROES } from './heroes.js'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const py = fs.readFileSync(path.join(root, 'assets/print/build_prints.py'), 'utf8')
const pyStr = s => s.slice(1, -1).replace(/\\'/g, "'").replace(/\\"/g, '"')
const STR = String.raw`("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')`
const tuple = new RegExp(String.raw`\(\s*${STR}\s*,\s*${STR}\s*,\s*${STR}\s*,\s*${STR}\s*,\s*${STR}\s*,\s*${STR}\s*\)`, 'g')
const chars = new Map()
for (const m of py.matchAll(tuple)) {
  const [name, real, faction, side, power, powerText] = m.slice(1).map(pyStr)
  chars.set(name, { name, real, faction, side, power, powerText })
}
const list = name => [...(py.match(new RegExp(`${name} = \\[([\\s\\S]*?)\\]`))?.[1] || '').matchAll(/"([^"]+)"/g)].map(m => m[1])
const printed = [...list('CORE_SET'), ...list('EXTRA_SET')]

const errors = []
if (printed.length !== HEROES.length) errors.push(`build_prints.py prints ${printed.length} cards, heroes.js has ${HEROES.length}`)
printed.forEach((name, i) => {
  const c = chars.get(name)
  const h = HEROES[i]
  if (!c) return errors.push(`${name} is in CORE_SET/EXTRA_SET but not in CHARS`)
  if (!h || h.name !== name) return errors.push(`position ${i + 1}: build_prints.py has ${name}, heroes.js has ${h?.name}`)
  for (const k of ['real', 'faction', 'side', 'power', 'powerText']) if (c[k] !== h[k]) errors.push(`${name}.${k}: "${h[k]}" should be "${c[k]}"`)
  if (h.extra !== list('EXTRA_SET').includes(name)) errors.push(`${name}.extra is wrong`)
})
if (errors.length) { console.error('FAIL: shared/heroes.js is out of sync with the printed cards:\n  ' + errors.join('\n  ')); process.exit(1) }
console.log(`PASS: ${HEROES.length} heroes match assets/print/build_prints.py`)
