#!/usr/bin/env node
// Content guard: the repository is public, so terms of a private denylist (real player names, other game names, the
// owner's email…) must never be committed or pushed. The denylist itself never lives in the repository.
//
//   node scripts/content-guard.mjs [--text-stdin]
//
// Terms: the file named by $EONEOM_DENYLIST, else ~/.config/eoneom/denylist.txt; one term per line, `#` starts a
// comment, blank lines ignored. Matching is case-insensitive and whole-word (letters, digits and `_` bound a word).
//
// Scanned:
// - the added lines of `git diff HEAD` (staged and unstaged changes);
// - every untracked file that is not ignored (a later `git add -A` would pick it up);
// - the patches and messages of the commits not yet on the upstream (`@{u}..HEAD`), when an upstream exists;
// - with --text-stdin, the text read from stdin (the hook passes the git command, which may hold a commit message).
//
// A match prints `file:line` and the term masked to its first letter and length, so the term never reaches a log.
// Exit codes: 0 clean (or no denylist: warning), 1 match, 2 unexpected error.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const MAX_FILE_BYTES = 5 * 1024 * 1024

const fail = (message) => {
  console.error(`content guard: ${message}`)
  process.exit(2)
}

const denylistPath = process.env.EONEOM_DENYLIST || path.join(os.homedir(), '.config', 'eoneom', 'denylist.txt')
if (!fs.existsSync(denylistPath)) {
  console.error(`content guard: warning: no denylist at ${denylistPath} (set EONEOM_DENYLIST or create it); nothing checked.`)
  process.exit(0)
}

const terms = fs.readFileSync(denylistPath, 'utf8')
  .split(/\r?\n/)
  .map((line) => line.replace(/(^|\s)#.*$/, '').trim())
  .filter(Boolean)
if (terms.length === 0) {
  console.error(`content guard: warning: ${denylistPath} lists no term; nothing checked.`)
  process.exit(0)
}

const escape = (term) => term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const matchers = terms.map((term) => ({
  term,
  regex: new RegExp(`(?<![\\p{L}\\p{N}_])${escape(term)}(?![\\p{L}\\p{N}_])`, 'iu'),
}))
const mask = (term) => `${term[0]}${'*'.repeat(Math.max(term.length - 1, 0))} (${term.length} chars)`

const git = (args, { allowFail = false } = {}) => {
  try {
    return execFileSync('git', args, { encoding: 'utf8', maxBuffer: 512 * 1024 * 1024, stdio: [ 'ignore', 'pipe', 'pipe' ] })
  } catch (error) {
    if (allowFail) return null
    fail(`git ${args.join(' ')} failed: ${String(error.stderr || error.message).trim()}`)
  }
}

if (git([ 'rev-parse', '--is-inside-work-tree' ], { allowFail: true })?.trim() !== 'true') {
  console.error('content guard: warning: not inside a git work tree; nothing checked.')
  process.exit(0)
}
process.chdir(git([ 'rev-parse', '--show-toplevel' ]).trim())

const findings = []
const scanLine = (where, line, text) => {
  for (const { term, regex } of matchers) {
    if (regex.test(text)) findings.push({ where, line, term })
  }
}

// Added lines of a unified diff (`-U0`), with their line numbers in the new file.
const scanPatch = (patch, label = '') => {
  let file = null
  let lineNo = 0
  for (const raw of patch.split('\n')) {
    if (raw.startsWith('+++ ')) {
      file = raw === '+++ /dev/null' ? null : raw.slice(4).replace(/^b\//, '')
      continue
    }
    if (raw.startsWith('@@')) {
      const m = /\+(\d+)(?:,\d+)?/.exec(raw)
      lineNo = m ? Number(m[1]) : 0
      continue
    }
    if (file && raw.startsWith('+')) {
      scanLine(`${label}${file}`, lineNo, raw.slice(1))
      lineNo += 1
    }
  }
}

const hasHead = git([ 'rev-parse', '--verify', '-q', 'HEAD' ], { allowFail: true }) !== null

// 1. Staged and unstaged changes.
if (hasHead) {
  scanPatch(git([ 'diff', 'HEAD', '-U0', '--no-color', '--no-ext-diff', '--text' ]))
} else {
  scanPatch(git([ 'diff', '--cached', '-U0', '--no-color', '--no-ext-diff', '--text' ]))
}

// 2. Untracked, non-ignored files.
for (const file of git([ 'ls-files', '-z', '--others', '--exclude-standard' ]).split('\0').filter(Boolean)) {
  let stat
  try {
    stat = fs.lstatSync(file)
  } catch {
    continue
  }
  if (!stat.isFile() || stat.size > MAX_FILE_BYTES) continue
  const content = fs.readFileSync(file)
  if (content.includes(0)) continue // binary
  content.toString('utf8').split('\n').forEach((text, index) => scanLine(file, index + 1, text))
}

// 3. Commits not yet on the upstream: every patch (a term added then removed is still in history) and every message.
const upstream = git([ 'rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{u}' ], { allowFail: true })?.trim()
if (upstream && hasHead) {
  for (const sha of git([ 'rev-list', '@{u}..HEAD' ]).split('\n').filter(Boolean)) {
    const short = sha.slice(0, 8)
    git([ 'log', '-1', '--format=%B', sha ]).split('\n').forEach((text, index) => scanLine(`commit ${short} message`, index + 1, text))
    scanPatch(git([ 'show', '--format=', '-U0', '--no-color', '--no-ext-diff', '--text', sha ]), `commit ${short}: `)
  }
}

// 4. Extra text (the git command line, with its commit message).
if (process.argv.includes('--text-stdin')) {
  const text = fs.readFileSync(0, 'utf8')
  text.split('\n').forEach((line, index) => scanLine('(command)', index + 1, line))
}

if (findings.length === 0) {
  console.log(`content guard: OK (${terms.length} terms${upstream ? `, upstream ${upstream}` : ', no upstream'})`)
  process.exit(0)
}

console.log(`content guard: ${findings.length} denylisted match(es):`)
for (const { where, line, term } of findings.slice(0, 50)) console.log(`  ${where}:${line}  ${mask(term)}`)
if (findings.length > 50) console.log(`  … and ${findings.length - 50} more`)
process.exit(1)
