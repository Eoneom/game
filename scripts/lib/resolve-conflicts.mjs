#!/usr/bin/env node
// Auto-resolves the doc conflicts of `scripts/integrate-worktree.sh` (diff3 markers: ours ||||||| base ======= theirs).
//
//   node scripts/lib/resolve-conflicts.mjs <file>…
//
// Per conflict hunk:
// - inside a generated specs-index part (`<!-- specs-index:… -->` block) or anywhere in `specs/README.md` when the repo
//   has `scripts/specs-index.mjs`: take ours; the caller reruns the generator afterwards;
// - `specs/README.md` without the generator: the table rows of both sides, one per slice, keeping the row whose status
//   is the most advanced (Implemented > Partly implemented > In progress > Planned > Draft), in slice order;
// - `specs/**/*.md` and `CONTEXT.md` where both sides only added text after the common base: base, ours, a blank line,
//   theirs;
// - anything else (and every code file) stays as it is.
// Prints one JSON line per file: { file, resolved, remaining, generated }. Rewrites only the files it changed.
import fs from 'node:fs'
import path from 'node:path'

const root = process.cwd()
const hasGenerator = fs.existsSync(path.join(root, 'scripts', 'specs-index.mjs'))
const STATUS_RANK = [
  [ /^Implemented\b/i, 5 ],
  [ /^Partly implemented\b/i, 4 ],
  [ /^In progress\b/i, 3 ],
  [ /^Planned\b/i, 2 ],
  [ /Draft/i, 1 ],
]

const isDoc = (file) => file === 'CONTEXT.md' || (/^specs\/.+\.md$/.test(file) && file !== 'specs/README.md')
const isReadme = (file) => file === 'specs/README.md'

const rowSlice = (line) => /^\|\s*(\d{3})\s*\|/.exec(line)?.[1] ?? null
const rowRank = (line) => {
  const cells = line.split('|').map((cell) => cell.trim())
  const status = cells[3] ?? ''
  return STATUS_RANK.find(([ re ]) => re.test(status))?.[1] ?? 0
}

/**
 * README rows of both sides, one per slice, the most advanced status winning; on a tie, the side that changed the row
 * (compared to the diff3 base) wins, else ours. Null when a side holds anything but table rows.
 */
const mergeRows = (ours, base, theirs) => {
  const lines = [ ...ours, ...theirs ].filter((line) => line.trim() !== '')
  if (!lines.every((line) => rowSlice(line))) return null
  const baseRows = new Set(base ?? [])
  const best = new Map()
  for (const line of lines) {
    const slice = rowSlice(line)
    const current = best.get(slice)
    const better = !current || rowRank(line) > rowRank(current) ||
      (rowRank(line) === rowRank(current) && baseRows.has(current) && !baseRows.has(line))
    if (better) best.set(slice, line)
  }
  return [ ...best.keys() ].sort().map((slice) => best.get(slice))
}

const startsWith = (lines, prefix) => prefix.every((line, i) => lines[i] === line)

/** Both sides kept the base and only appended after it (an empty base counts): base, ours, blank, theirs. */
const mergeAppends = (ours, base, theirs) => {
  if (base === null) return null // no diff3 base section: cannot tell additions from edits
  if (!startsWith(ours, base) || !startsWith(theirs, base)) return null
  const trimEnd = (lines) => {
    const copy = [ ...lines ]
    while (copy.length && copy[copy.length - 1].trim() === '') copy.pop()
    return copy
  }
  // Ours keeps its own leading blank line (the separation from the base); theirs gets exactly one.
  const a = trimEnd(ours.slice(base.length))
  const b = trimEnd(theirs.slice(base.length))
  while (a.length && b.length && b[0].trim() === '') b.shift()
  return [ ...base, ...a, ...(a.length && b.length ? [ '' ] : []), ...b ]
}

for (const file of process.argv.slice(2)) {
  const full = path.join(root, file)
  if (!fs.existsSync(full)) continue
  const text = fs.readFileSync(full, 'utf8')
  const lines = text.split('\n')
  const out = []
  let resolved = 0
  let remaining = 0
  let generated = false
  let inGenerated = false
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    if (!line.startsWith('<<<<<<< ')) {
      if (/<!-- specs-index:[\w:-]*start -->/.test(line)) inGenerated = true
      if (/<!-- specs-index:[\w:-]*end -->/.test(line)) inGenerated = false
      out.push(line)
      continue
    }
    // Parse one hunk.
    const ours = []
    let base = null
    const theirs = []
    let section = 'ours'
    let j = i + 1
    for (; j < lines.length; j++) {
      const l = lines[j]
      if (l.startsWith('||||||| ') || l === '|||||||') { section = 'base'; base = []; continue }
      if (l === '=======') { section = 'theirs'; continue }
      if (l.startsWith('>>>>>>> ') || l === '>>>>>>>') break
      if (section === 'ours') ours.push(l)
      else if (section === 'base') base.push(l)
      else theirs.push(l)
    }
    const hunk = lines.slice(i, j + 1)
    const touchesGenerated = inGenerated || hunk.some((l) => l.includes('<!-- specs-index:'))
    let merged = null
    if ((touchesGenerated && (isDoc(file) || isReadme(file))) || (isReadme(file) && hasGenerator)) {
      merged = ours
      generated = true
    } else if (isReadme(file)) {
      merged = mergeRows(ours, base, theirs)
    } else if (isDoc(file)) {
      merged = mergeAppends(ours, base, theirs)
    }
    if (merged) {
      out.push(...merged)
      resolved += 1
      // Keep tracking generated blocks through the kept side.
      for (const l of merged) {
        if (/<!-- specs-index:[\w:-]*start -->/.test(l)) inGenerated = true
        if (/<!-- specs-index:[\w:-]*end -->/.test(l)) inGenerated = false
      }
    } else {
      out.push(...hunk)
      remaining += 1
    }
    i = j
  }
  if (resolved > 0) fs.writeFileSync(full, out.join('\n'))
  console.log(JSON.stringify({ file, resolved, remaining, generated }))
}
