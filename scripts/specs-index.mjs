// Spec bookkeeping, generated so that slices built in parallel don't conflict in docs.
//
// `yarn specs:index` (node scripts/specs-index.mjs) rewrites:
// - the slice table of `specs/README.md`, between `<!-- specs-index:start -->` and `<!-- specs-index:end -->`, from
//   each spec's number, `**Index**:` line, `**Status**:` line (normalised by STATUS_RULES) and folder;
// - a « ## Later slices » block at the end of every spec that another slice changes, between
//   `<!-- specs-index:later-slices:start -->` and `<!-- specs-index:later-slices:end -->`, from the « Updates to other
//   specs » tables of all specs.
// `yarn specs:check` (`--check`) writes nothing. It fails when a generated part is stale, when a spec lacks its Status
// or Index line, or when an « Updates to other specs » row names a spec that doesn't exist.
// `--root <dir>` runs on another copy of the repository (tests). Pure: reads `specs/`, no network.
//
// Merge conflict inside a generated part: take either side, then rerun `yarn specs:index`.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const README_START = '<!-- specs-index:start -->'
const README_END = '<!-- specs-index:end -->'
const LATER_START = '<!-- specs-index:later-slices:start -->'
const LATER_END = '<!-- specs-index:later-slices:end -->'

/** First match wins, on the text after `**Status**:`. `label` is used in backlinks, `readme` in the README table. */
const STATUS_RULES = [
  { pattern: /^(As implemented|Implemented)\b/i, label: 'Implemented', readme: 'Implemented' },
  { pattern: /^Pushes? [^.;]* implemented\b/i, label: 'Partly implemented', readme: 'Partly implemented' },
  { pattern: /^Planned\b/i, label: 'Planned', readme: 'Planned' },
  { pattern: /^(\*\*)?Draft\b/i, label: 'Draft', readme: '**Draft — needs refinement, not implementable**' },
]

const args = process.argv.slice(2)
const checkOnly = args.includes('--check')
const rootFlag = args.indexOf('--root')
const root = rootFlag >= 0 ? args[rootFlag + 1] : join(dirname(fileURLToPath(import.meta.url)), '..')
const specsDir = join(root, 'specs')

const errors = []
const warnings = []

const specs = readSpecs()
const byNumber = new Map(specs.map((spec) => [ spec.number, spec ]))
const updates = specs.flatMap(readUpdates)

const outputs = new Map()
const readmePath = join(specsDir, 'README.md')
const readme = readFileSync(readmePath, 'utf8')
outputs.set(readmePath, { before: readme, after: renderReadme(readme) })
let backlinkCount = 0
for (const spec of specs) {
  const after = renderLaterSlices(spec)
  outputs.set(spec.path, { before: spec.text, after })
}

for (const [ path, { before } ] of outputs) {
  if (/^(<{7}|={7}|>{7})( |$)/m.test(before)) {
    errors.push(`${relative(root, path)}: merge conflict markers. In a generated part, take either side, then rerun \`yarn specs:index\`.`)
  }
}

for (const warning of warnings) console.warn(`warning: ${warning}`)
if (errors.length > 0) {
  for (const error of errors) console.error(`error: ${error}`)
  process.exit(1)
}

const stale = [ ...outputs ].filter(([ , { before, after } ]) => before !== after).map(([ path ]) => path)
if (checkOnly) {
  if (stale.length > 0) {
    for (const path of stale) console.error(`stale: ${relative(root, path)}`)
    console.error('Generated spec bookkeeping is stale: run `yarn specs:index`.')
    process.exit(1)
  }
  console.log(`specs:check OK: ${specs.length} specs, ${backlinkCount} later-slice lines.`)
} else {
  for (const path of stale) writeFileSync(path, outputs.get(path).after)
  console.log(`specs:index: ${stale.length} file(s) updated, ${specs.length} specs, ${backlinkCount} later-slice lines.`)
}

function readSpecs() {
  const result = []
  for (const dir of readdirSync(specsDir).sort()) {
    const folder = dir.match(/^(\d{3})-[a-z0-9-]+$/)
    if (!folder) continue
    const path = join(specsDir, dir, 'spec.md')
    if (!existsSync(path)) {
      errors.push(`specs/${dir} has no spec.md.`)
      continue
    }
    const text = readFileSync(path, 'utf8')
    const lines = text.split('\n')
    const where = `specs/${dir}/spec.md`
    const h1 = lines[0].match(/^# Slice (\d{3}) — (.+)$/)
    if (!h1 || h1[1] !== folder[1]) {
      errors.push(`${where}: the first line must be « # Slice ${folder[1]} — <title> ».`)
      continue
    }
    const spec = { number: folder[1], dir, path, text, lines, title: h1[2].trim(), merged: /^merged into \d{3}$/i.test(h1[2]) }
    result.push(spec)
    if (spec.merged) continue

    const headerEnd = lines.findIndex((line, i) => i > 0 && line.startsWith('## '))
    const header = lines.slice(0, headerEnd < 0 ? lines.length : headerEnd)
    const statuses = header.flatMap((line) => line.match(/^\*\*Status\*\*:\s*(.+)$/)?.[1] ?? [])
    const indexes = header.flatMap((line) => line.match(/^\*\*Index\*\*:\s*(.+)$/)?.[1] ?? [])
    if (statuses.length === 0) errors.push(`${where}: missing « **Status**: … » line before the first « ## » heading.`)
    if (statuses.length > 1) warnings.push(`${where}: ${statuses.length} Status lines, the last one is used.`)
    if (indexes.length !== 1) errors.push(`${where}: needs exactly one « **Index**: … » line before the first « ## » heading.`)
    if (statuses.length > 0) {
      const status = statuses.at(-1).trim()
      spec.status = STATUS_RULES.find((rule) => rule.pattern.test(status))
      if (!spec.status) errors.push(`${where}: unknown status « ${status} » (see STATUS_RULES in scripts/specs-index.mjs).`)
    }
    if (indexes.length === 1) {
      spec.index = indexes[0].trim()
      if (spec.index.includes('|')) errors.push(`${where}: the Index line can't contain « | ».`)
    }
  }
  return result
}

/** Rows of the spec's « Updates to other specs » table: `{ source, targets, change }`. */
function readUpdates(spec) {
  const start = spec.lines.findIndex((line) => /^#{2,6} Updates to other specs\s*$/.test(line))
  if (start < 0) return []
  const rows = []
  let inTable = false
  for (const line of spec.lines.slice(start + 1)) {
    if (/^#{1,6} /.test(line)) break
    if (!line.startsWith('|')) {
      if (inTable) break
      continue
    }
    inTable = true
    rows.push(line)
  }
  const where = `specs/${spec.dir}/spec.md « Updates to other specs »`
  const result = []
  for (const row of rows.slice(2)) {
    const cells = row.match(/^\|([^|]*)\|(.*?)\|?\s*$/)
    if (!cells) {
      errors.push(`${where}: can't read row « ${row} ».`)
      continue
    }
    const cell = cells[1].trim()
    const change = cells[2].trim()
    const targets = new Set()
    const links = [ ...cell.matchAll(/\[[^\]]*\]\(([^)\s]+)\)/g) ]
    for (const [ , href ] of links) {
      const link = href.match(/^(?:\.\.\/)?((\d{3})-[^/]+)\/spec\.md(#.*)?$/)
      if (!link) continue
      if (!existsSync(join(specsDir, link[1], 'spec.md'))) errors.push(`${where}: link to missing spec « ${href} ».`)
      targets.add(link[2])
    }
    if (links.length === 0) for (const [ number ] of cell.matchAll(/(?<![\w.])\d{3}(?![\w.])/g)) targets.add(number)
    if (targets.size === 0) {
      // A file outside `specs/` (`CONTEXT.md`, `README.md`): not a spec, nothing to link back.
      if (!/^`?[\w./-]+\.(md|ts|tsx|js|json)`?$/.test(cell)) errors.push(`${where}: no spec number in « ${cell} ».`)
      continue
    }
    for (const target of targets) {
      if (!byNumber.has(target)) errors.push(`${where}: row « ${cell} » names spec ${target}, which doesn't exist.`)
    }
    targets.delete(spec.number)
    result.push({ source: spec, targets: [ ...targets ].filter((target) => byNumber.has(target)), change })
  }
  return result
}

function renderReadme(text) {
  const start = text.indexOf(README_START)
  const end = text.indexOf(README_END)
  if (start < 0 || end < start) {
    errors.push(`specs/README.md: missing ${README_START} … ${README_END} markers around the slice table.`)
    return text
  }
  const rows = specs.filter((spec) => !spec.merged && spec.status && spec.index).map((spec) =>
    `| ${spec.number} | ${spec.index} | ${spec.status.readme} | [spec](./${spec.dir}/spec.md) |`)
  const table = [ '| Slice | Topic | Status | Spec |', '| --- | --- | --- | --- |', ...rows ].join('\n')
  return `${text.slice(0, start)}${README_START}\n${table}\n${text.slice(end)}`
}

function renderLaterSlices(spec) {
  const blockPattern = new RegExp(`\\n*${escapeRegExp(LATER_START)}[\\s\\S]*?${escapeRegExp(LATER_END)}\\n*`)
  const base = spec.text.replace(blockPattern, '\n\n')
  const changes = new Map()
  for (const update of updates) {
    if (!update.targets.includes(spec.number)) continue
    const list = changes.get(update.source.number) ?? []
    list.push(update.change)
    changes.set(update.source.number, list)
  }
  if (changes.size === 0) return base === spec.text ? spec.text : `${base.replace(/\s*$/, '')}\n`

  // A slice that already has a hand-written section here (« … (slice 064) », the way slices up to 078 recorded their
  // changes) gets no generated line: that section is the record.
  const headings = headingTexts(base)
  const numbers = [ ...changes.keys() ].sort()
    .filter((number) => !headings.some((heading) => mentionsSlice(heading, number)))
  if (numbers.length === 0) return base === spec.text ? spec.text : `${base.replace(/\s*$/, '')}\n`
  const lines = numbers.map((number) => {
    const source = byNumber.get(number)
    const status = source.status && source.status.label !== 'Implemented' ? ` (${source.status.label})` : ''
    // The change's own anchors (`[§2](#2-…)`) point into the slice that wrote it.
    const text = changes.get(number).map((change) => change.replace(/\]\(#/g, `](../${source.dir}/spec.md#`))
    backlinkCount += 1
    return `- [${source.number} — ${source.title}](../${source.dir}/spec.md)${status}: ${text.join(' ')}`
  })
  const block = [
    LATER_START,
    '## Later slices',
    '',
    '_Generated by `yarn specs:index` from the « Updates to other specs » table of each slice below: do not edit._',
    '',
    ...lines,
    LATER_END,
  ].join('\n')
  return `${base.replace(/\s*$/, '')}\n\n${block}\n`
}

/** The text of every heading outside code fences, without link targets and code or bold marks. */
function headingTexts(text) {
  const result = []
  let fence = null
  for (const line of text.split('\n')) {
    const fenceMark = line.match(/^\s*(```|~~~)/)
    if (fenceMark) {
      if (fence === null) fence = fenceMark[1]
      else if (fence === fenceMark[1]) fence = null
      continue
    }
    if (fence !== null) continue
    const heading = line.match(/^#{1,6}\s+(.+?)\s*#*\s*$/)
    if (!heading) continue
    result.push(heading[1].replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[`*]/g, '').trim())
  }
  return result
}

/** A hand-written section for a slice: « … (slice 064) », « … (064) » or « … slice 064 » in a heading. */
function mentionsSlice(plain, number) {
  return new RegExp(`\\((?:slice\\s+)?${number}\\)|\\bslice\\s+${number}\\b`).test(plain)
}

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}
