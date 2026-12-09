/// <reference types="node" />
/* eslint-disable no-template-curly-in-string -- the cases are source code samples, template literals included. */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

/**
 * Slice 067 guard: coordinates, resource amounts, confirmations, numbers, durations and dates go through the shared
 * components and helpers. Scans
 * `apps/web/src/**\/*.{ts,tsx}` minus tests and the operator console (`modules/admin/`, out of scope).
 */

const SRC_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

interface Violation {
  file: string
  line: number
  match: string
  message: string
}

interface LineRule {
  id: number
  message: string
  pattern: RegExp
  /** Files (relative to `apps/web/src`) or folders (ending with `/`) where the pattern is allowed. */
  allowed: string[]
  /** Only `.tsx` files. */
  tsxOnly?: boolean
}

/** Coordinates kept as text on purpose (slice 067 §1.6): options, buttons, titles, the map's own selection, radio. */
const TEXT_COORDINATES = [
  'ui/shell/location-switcher.tsx',
  'modules/movement/send/step-destination.tsx',
  'modules/route/form.tsx',
  // Slice 076: the seeding dialog's « Depuis » / « Au-dessus de » options.
  'modules/world-event/clearing-dialog.tsx',
  'modules/guild/my-guild.tsx',
  'modules/relic/copy-card.tsx',
  'modules/relic/map-use.tsx',
  'modules/map/hover-card.tsx',
  'modules/map/cell-menu.tsx',
  'modules/map/drawer/cell.tsx',
  'modules/map/page.tsx',
  'modules/movement/location-label.tsx',
  'modules/movement/send/index.tsx',
  'ui/coordinates-link.tsx',
  'ui/copy-coordinates.tsx',
]

const lineRules: LineRule[] = [
  {
    id: 1,
    message: 'Hand-built coordinates: use CoordinatesLink, or formatCoordinates for text (067).',
    pattern: /\$\{[^}]*\bx\}(?:, ?|\.)\$\{[^}]*\by\}|\{[\w.?]*\.x\}, ?\{[\w.?]*\.y\}/,
    allowed: [ 'helpers/coordinates.ts' ],
  },
  {
    id: 2,
    message: 'formatCoordinates in JSX: render a CoordinatesLink (067 §1.6 lists the text-only places).',
    pattern: /\bformatCoordinates\(/,
    allowed: TEXT_COORDINATES,
    tsxOnly: true,
  },
  {
    id: 3,
    message: 'Number + resource word: use ResourceAmount / ResourceList, or formatResources for text (067).',
    pattern: /\}(?:\s|&nbsp;|\\u00a0)+(?:plastique|champignons?|plasma|eau(?: pure)?|énergie)(?![\p{L}])/u,
    allowed: [ 'ui/resource/' ],
  },
  {
    id: 4,
    message: 'Resource glyph: use the resource icon (067).',
    pattern: /[▣◍]/,
    allowed: [],
  },
  {
    id: 5,
    message: 'Native confirm: use ConfirmButton (067 §3.1).',
    pattern: /\bwindow\.confirm\(/,
    allowed: [],
  },
  {
    id: 6,
    message: 'Old compact number: use formatCompact (« 12,4 k », exact value in title) or ResourceAmount (067 §3.3).',
    pattern: /\b(?:transformDecimals|formatCompactAmount|formatExactAmount)\(/,
    allowed: [],
  },
  {
    id: 7,
    message: 'Hand-formatted integer: use formatInteger from helpers/number (067 §3.3).',
    pattern: /\.toLocaleString\((?:'fr-FR')?\)|\bIntl\.NumberFormat\('fr-FR'(?:, \{ maximumFractionDigits: 0 \})?\)/,
    allowed: [ 'helpers/number.ts' ],
  },
  {
    id: 8,
    message: 'Old duration helper: use formatDuration from helpers/duration (067 §3.4).',
    pattern: /\b(?:formatTime|formatDurationMmSs|formatCompactDuration|transformApproximateTimeUntilSeconds)\(/,
    allowed: [],
  },
  {
    id: 9,
    message: 'Absolute date in a player screen: render GameTime, or formatGameTime for text (067 §3.4).',
    pattern: /\bformatDate\(/,
    allowed: [],
  },
]

const isAllowed = (file: string, allowed: string[]): boolean =>
  allowed.some(entry => (entry.endsWith('/') ? file.startsWith(entry) : file === entry))

/** Scans one source file; `file` is relative to `apps/web/src` with `/` separators. */
const scanSource = (file: string, content: string): Violation[] => {
  const violations: Violation[] = []
  content.split('\n').forEach((line, index) => {
    for (const rule of lineRules) {
      if (rule.tsxOnly && !file.endsWith('.tsx')) continue
      if (isAllowed(file, rule.allowed)) continue
      const match = line.match(rule.pattern)?.[0]
      if (match) violations.push({ file, line: index + 1, match, message: rule.message })
    }
  })
  return violations
}

const listSources = (dir: string): string[] =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) return listSources(full)
    if (!/\.(ts|tsx)$/.test(entry.name)) return []
    if (/\.(test|spec)\./.test(entry.name) || entry.name === 'routeTree.gen.ts') return []
    return [ full ]
  })

const format = (violations: Violation[]): string =>
  violations.map(v => `${v.file}:${v.line}: ${v.match} — ${v.message}`).join('\n')

describe('consistency guard (067)', () => {
  it('finds no hand-built coordinates, resource words, glyphs, native confirm or old formats in apps/web/src', () => {
    const violations = listSources(SRC_DIR)
      .map(full => path.relative(SRC_DIR, full).split(path.sep).join('/'))
      .filter(file => !file.startsWith('modules/admin/'))
      .flatMap(file => scanSource(file, fs.readFileSync(path.join(SRC_DIR, file), 'utf8')))
    expect(format(violations)).toBe('')
  })

  const fixtures: { rule: number, file: string, bad: string, good: string }[] = [
    { rule: 1, file: 'modules/x.tsx', bad: 'const at = `(${c.x}, ${c.y})`', good: 'const key = `${c.x}:${c.y}`' },
    { rule: 1, file: 'modules/x.tsx', bad: '<span>({city.coordinates.x}, {city.coordinates.y})</span>', good: '<CoordinatesLink coordinates={city.coordinates} />' },
    { rule: 1, file: 'modules/x.ts', bad: 'return `${coordinates.x}.${coordinates.y}`', good: 'ctx.moveTo(point.x, point.y)' },
    { rule: 2, file: 'modules/x.tsx', bad: '<p>{formatCoordinates(report.origin)}</p>', good: '<CoordinatesLink coordinates={report.origin} />' },
    { rule: 3, file: 'modules/x.ts', bad: 'return `${amount} plastique`', good: 'return formatResources({ plastic: amount })' },
    { rule: 3, file: 'modules/x.tsx', bad: '<p>{count} champignons</p>', good: '<ResourceAmount resource="mushroom" amount={count} />' },
    { rule: 3, file: 'modules/x.tsx', bad: '<span>{price}&nbsp;eau</span>', good: '<p>Le plastique se négocie ici</p>' },
    { rule: 4, file: 'modules/x.ts', bad: 'const glyph = \'▣\'', good: 'const glyph = \'☼\'' },
    { rule: 5, file: 'modules/x.tsx', bad: 'if (window.confirm(\'Supprimer ?\')) remove()', good: '<ConfirmButton onConfirm={remove}>Supprimer</ConfirmButton>' },
    { rule: 6, file: 'modules/x.tsx', bad: '<td>{transformDecimals(stock)}</td>', good: '<td title={formatInteger(stock)}>{formatCompact(stock)}</td>' },
    { rule: 6, file: 'ui/x.tsx', bad: '/ {formatCompactAmount(capacity)}', good: '/ {formatCompact(capacity)}' },
    { rule: 7, file: 'modules/x.tsx', bad: '{route.capacity.toLocaleString(\'fr-FR\')}', good: '{formatInteger(route.capacity)}' },
    { rule: 7, file: 'modules/x.ts', bad: 'const integer = new Intl.NumberFormat(\'fr-FR\')', good: 'ratio.toLocaleString(\'fr-FR\', { maximumFractionDigits: 2 })' },
    { rule: 7, file: 'modules/x.tsx', bad: '{new Date(at).toLocaleString()}', good: '<GameTime at={at} />' },
    { rule: 8, file: 'modules/x.tsx', bad: '{formatTime(remaining)}', good: '{formatDuration(remaining, \'precise\')}' },
    { rule: 8, file: 'modules/x.ts', bad: 'return formatCompactDuration(seconds)', good: 'return formatDuration(seconds)' },
    { rule: 9, file: 'modules/x.tsx', bad: 'Envoyée le {formatDate(created_at)}', good: 'Envoyée <GameTime at={created_at} />' },
  ]

  it.each(fixtures)('rule $rule flags « $bad » and accepts « $good »', ({ rule, file, bad, good }) => {
    const message = lineRules.find(r => r.id === rule)?.message
    expect(scanSource(file, bad).map(v => v.message)).toContain(message)
    expect(scanSource(file, good)).toEqual([])
  })

  it('honours the allowlists', () => {
    expect(scanSource('helpers/coordinates.ts', 'export const f = ({ x, y }) => `(${x}, ${y})`')).toEqual([])
    expect(scanSource('ui/resource/format.ts', 'return `${amount} plastique`')).toEqual([])
    expect(scanSource('modules/map/hover-card.tsx', '<p>{formatCoordinates(c)}</p>')).toEqual([])
    expect(scanSource('modules/x.ts', 'const label = formatCoordinates(c)')).toEqual([])
    expect(scanSource('helpers/number.ts', 'const integerFormat = new Intl.NumberFormat(\'fr-FR\', { maximumFractionDigits: 0 })')).toEqual([])
  })
})
