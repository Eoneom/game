#!/usr/bin/env node
// The « done » chain of CLAUDE.md in one command, with a compact summary.
//
//   yarn verify                     full: install, API client build, builds (web bundle budget), server and web tests
//                                   with coverage thresholds, typecheck, lint, knip, content guard, specs:check
//   yarn verify:changed [base]      inner loop: only the tests related to the files changed since `base` (default
//                                   HEAD: uncommitted changes, untracked files included), typecheck, ESLint on the
//                                   changed files, content guard, specs:check; no coverage
//
// Every step runs even when another fails (only a failed prerequisite skips a step). Option: --parallel-tests (run the
// server and web test suites at the same time). Logs go to a temporary folder (os.tmpdir(), printed at the end), never
// into the repository. Exit code 1 when any step fails.
import { spawn, execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const args = process.argv.slice(2)
const changedIndex = args.indexOf('--changed')
const changedMode = changedIndex !== -1
const base = changedMode && args[changedIndex + 1] && !args[changedIndex + 1].startsWith('--') ? args[changedIndex + 1] : 'HEAD'
// The two test suites each spread over every core. Measured on 16 threads (other work running): both suites together,
// both capped at 8 workers, or one after the other (the server suite first, alongside lint, typecheck, builds and knip)
// all take ~75 s of wall time, but running both at once oversubscribes the CPU and once made a timing-sensitive web test
// fail. Hence one suite at a time by default; --parallel-tests runs both together.
const heavySlots = args.includes('--parallel-tests') ? 2 : 1

const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
const LOG_DIR = fs.mkdtempSync(path.join(os.tmpdir(), `eoneom-verify-${stamp}-`))
const CI_ENV = { CI: 'true', FORCE_COLOR: '0', NO_COLOR: '1' }

const stripAnsi = (text) => text.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '')
const seconds = (ms) => `${(ms / 1000).toFixed(1)} s`

// ---------------------------------------------------------------------------------------------------------------------
// Steps

/** A step: `id`, `cmd` (argv), optional `cwd`, `env`, `needs` (ids), `heavy` (takes a heavy slot), `parse` (summary). */
const steps = []
const addStep = (step) => steps.push({ needs: [], heavy: false, cwd: ROOT, env: {}, ...step })

const vitestSummary = (log) => {
  const lines = []
  const files = /Test Files\s+(.+)/.exec(log)
  const tests = /^\s*Tests\s+(.+)/m.exec(log)
  if (files || tests) lines.push(`tests: ${tests ? tests[1].trim() : '?'} · files: ${files ? files[1].trim() : '?'}`)
  const coverage = [ 'Statements', 'Branches', 'Functions', 'Lines' ]
    .map((name) => {
      const m = new RegExp(`^${name}\\s*:\\s*([\\d.]+%)`, 'm').exec(log)
      return m ? `${name} ${m[1]}` : null
    })
    .filter(Boolean)
  if (coverage.length) lines.push(`coverage: ${coverage.join(' · ')}`)
  for (const m of log.matchAll(/^.*ERROR: Coverage.*$/gm)) lines.push(m[0].trim())
  // `FAIL  file > suite > test` lines of the failure report (a whole file failing to load has no `>`).
  const failed = [ ...new Set([ ...log.matchAll(/^\s*FAIL\s+(\S+\.(?:ts|tsx)(?:\s+>.*)?)$/gm) ].map((m) => m[1].trim())) ]
  if (failed.length) {
    lines.push(`failing (${failed.length}):`)
    for (const name of failed.slice(0, 15)) lines.push(`  ${name}`)
    if (failed.length > 15) lines.push(`  … ${failed.length - 15} more`)
  }
  return lines
}

const budgetSummary = (log) => {
  const m = /landing page total\s+\S+ kB\s+(\S+ kB) gzip \(budget (\S+ kB)\)/.exec(log)
  return m ? [ `landing page: ${m[1]} gzip / budget ${m[2]}` ] : []
}

const guardSummary = (log) => log.split('\n').filter((line) => /content guard|^\s{2}\S/.test(line)).slice(0, 12)

const errorLines = (log) => {
  const lines = log.split('\n').map((line) => line.trimEnd()).filter(Boolean)
  if (lines.length <= 12) return lines.map((line) => `  ${line.slice(0, 200)}`)
  const interesting = lines.filter((line) => /error|ERR!|✖|×|FAIL|Unused|Unlisted|Unresolved|failed|Error:|^\/\S+\.\w+$/i.test(line))
  const picked = (interesting.length ? interesting : lines.slice(-12)).slice(0, 12)
  return picked.map((line) => `  ${line.slice(0, 200)}`)
}

const yarn = (...rest) => [ 'yarn', ...rest ]

// In a worktree under `.claude/` (agents' worktrees), knip reports `migrate-cli.ts` as unused although the server's
// `db:migrate` script runs it; on the main checkout it does not. Only that exact, single finding is tolerated there.
const KNOWN_KNIP_FINDING = 'apps/server/src/adapter/database/migrate-cli.ts'
const knipWorktreeFalsePositive = (log) => {
  if (!ROOT.split(path.sep).includes('.claude')) return null
  const findings = log.split('\n').map((line) => line.trim()).filter(Boolean)
    .filter((line) => !/^Configuration hints|knip\.jsonc/.test(line))
  const ok = findings.length === 2 && findings[0] === 'Unused files (1)' && findings[1] === KNOWN_KNIP_FINDING
  return ok ? `tolerated: worktree-only false positive (${KNOWN_KNIP_FINDING})` : null
}

const git = (gitArgs) => execFileSync('git', gitArgs, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })

const changedFiles = () => {
  const tracked = git([ 'diff', '--name-only', '--diff-filter=d', base ]).split('\n')
  const untracked = git([ 'ls-files', '--others', '--exclude-standard' ]).split('\n')
  return [ ...new Set([ ...tracked, ...untracked ].filter(Boolean)) ].filter((file) => fs.existsSync(path.join(ROOT, file)))
}

const guardStep = { id: 'content-guard', cmd: [ process.execPath, 'scripts/content-guard.mjs' ], parse: guardSummary }
// The generated parts of the specs (README table, « Later slices » blocks) must be up to date; older checkouts have no
// generator, so the step only exists when the script does.
const SPECS_INDEX = path.join(ROOT, 'scripts', 'specs-index.mjs')
const addSpecsCheck = () => {
  if (fs.existsSync(SPECS_INDEX)) addStep({ id: 'specs:check', cmd: [ process.execPath, SPECS_INDEX, '--check' ] })
}

if (!changedMode) {
  addStep({ id: 'install', cmd: yarn('install', '--immutable') })
  addStep({ id: 'client:build', cmd: yarn('client:build'), needs: [ 'install' ] })
  // The web build, web tests and web typecheck each regenerate the router tree first; the generator rewrites the file
  // only when its content changes, so generating it once here keeps the concurrent runs from writing it.
  addStep({ id: 'router:generate', cmd: yarn('workspace', '@eoneom/web', 'router:generate'), needs: [ 'install' ] })
  const ready = [ 'client:build', 'router:generate' ]
  addStep({
    id: 'test:server', cmd: yarn('workspace', '@eoneom/server', 'test:coverage'), env: CI_ENV, needs: ready, heavy: true,
    parse: vitestSummary,
  })
  addStep({
    id: 'test:web', cmd: yarn('workspace', '@eoneom/web', 'test:ci:coverage'), env: CI_ENV, needs: ready, heavy: true,
    parse: vitestSummary,
  })
  addStep({ id: 'lint:server', cmd: yarn('workspace', '@eoneom/server', 'lint'), needs: ready })
  addStep({ id: 'lint:web', cmd: yarn('workspace', '@eoneom/web', 'lint'), needs: ready })
  addStep({ id: 'typecheck:server', cmd: yarn('workspace', '@eoneom/server', 'typecheck'), needs: ready })
  addStep({ id: 'typecheck:web', cmd: yarn('workspace', '@eoneom/web', 'typecheck'), needs: ready })
  addStep({ id: 'typecheck:client', cmd: yarn('workspace', '@eoneom/api-client', 'typecheck'), needs: ready })
  addStep({ id: 'build:server', cmd: yarn('server:build'), needs: ready })
  addStep({ id: 'build:web', cmd: yarn('web:build'), needs: ready, parse: budgetSummary })
  addStep({ id: 'knip', cmd: yarn('knip'), needs: ready, tolerate: knipWorktreeFalsePositive })
  addStep(guardStep)
  addSpecsCheck()
} else {
  const files = changedFiles()
  const code = files.filter((file) => /\.(ts|tsx|mts|cts|js|mjs|cjs|jsx)$/.test(file))
  const abs = (list) => list.map((file) => path.join(ROOT, file))
  const under = (prefix) => code.filter((file) => file.startsWith(prefix))
  const serverSrc = under('apps/server/src/')
  const webSrc = under('apps/web/src/')
  const shared = [ ...under('apps/server/src/core/'), ...under('packages/api-client/src/') ]
  console.log(`verify:changed against ${base}: ${files.length} changed file(s), ${code.length} code file(s)`)
  for (const file of files.slice(0, 30)) console.log(`  ${file}`)
  if (files.length > 30) console.log(`  … ${files.length - 30} more`)

  // The web imports the server core and the API client sources (aliases), so their changes concern its tests too.
  const serverRelated = [ ...new Set([ ...serverSrc, ...under('packages/api-client/src/') ]) ]
  const webRelated = [ ...new Set([ ...webSrc, ...shared ]) ]
  if (webRelated.length) addStep({ id: 'router:generate', cmd: yarn('workspace', '@eoneom/web', 'router:generate') })
  if (serverRelated.length) {
    addStep({
      id: 'test:server (related)', cwd: path.join(ROOT, 'apps/server'), env: CI_ENV, heavy: true, parse: vitestSummary,
      cmd: yarn('vitest', 'related', '--run', '--passWithNoTests', ...abs(serverRelated)),
    })
  }
  if (webRelated.length) {
    addStep({
      id: 'test:web (related)', cwd: path.join(ROOT, 'apps/web'), env: CI_ENV, heavy: true, parse: vitestSummary,
      needs: [ 'router:generate' ], cmd: yarn('vitest', 'related', '--run', '--passWithNoTests', ...abs(webRelated)),
    })
  }

  // Typecheck the workspaces a change can reach: the server core and the API client reach all three.
  const touchesShared = shared.length > 0 || files.some((file) => /(^|\/)(tsconfig[^/]*\.json|package\.json)$/.test(file))
  const typecheckServer = touchesShared || code.some((file) => file.startsWith('apps/server/'))
  const typecheckWeb = touchesShared || code.some((file) => file.startsWith('apps/web/'))
  if (touchesShared) addStep({ id: 'typecheck:client', cmd: yarn('workspace', '@eoneom/api-client', 'typecheck') })
  if (typecheckServer) addStep({ id: 'typecheck:server', cmd: yarn('workspace', '@eoneom/server', 'typecheck') })
  if (typecheckWeb) {
    addStep({ id: 'typecheck:web', cmd: yarn('workspace', '@eoneom/web', 'typecheck'), needs: [ 'router:generate' ].filter((id) => steps.some((s) => s.id === id)) })
  }

  // ESLint on the changed files of the linted folders (`yarn lint` covers apps/server/src and apps/web/src).
  const lintable = [ ...serverSrc, ...webSrc ].filter((file) => /\.(ts|tsx)$/.test(file))
  if (lintable.length) {
    addStep({ id: 'eslint (changed)', cmd: yarn('eslint', '--max-warnings', '0', '--no-warn-ignored', ...lintable) })
  }
  addStep(guardStep)
  addSpecsCheck()
}

// ---------------------------------------------------------------------------------------------------------------------
// Scheduler: every step whose needs passed starts at once, except that at most `heavySlots` heavy steps (the test
// suites, which spread over every core) run together.

const state = new Map(steps.map((step) => [ step.id, { status: 'pending' } ]))
let heavyRunning = 0
let failed = false
const started = Date.now()

const run = (step) => new Promise((resolve) => {
  const logFile = path.join(LOG_DIR, `${step.id.replace(/[^\w.-]+/g, '_')}.log`)
  const out = fs.openSync(logFile, 'w')
  const t0 = Date.now()
  const child = spawn(step.cmd[0], step.cmd.slice(1), {
    cwd: step.cwd,
    env: { ...process.env, ...step.env },
    stdio: [ 'ignore', out, out ],
  })
  const finish = (code) => {
    fs.closeSync(out)
    resolve({ code, ms: Date.now() - t0, logFile })
  }
  child.on('error', (error) => {
    fs.writeSync(out, `\n${error.stack}\n`)
    finish(127)
  })
  child.on('close', (code) => finish(code ?? 1))
})

await new Promise((resolveAll) => {
  const tick = () => {
    let running = 0
    for (const step of steps) {
      const s = state.get(step.id)
      if (s.status === 'running') running += 1
      if (s.status !== 'pending') continue
      const deps = step.needs.map((id) => state.get(id)?.status)
      if (deps.some((d) => d === 'fail' || d === 'skip')) {
        s.status = 'skip'
        continue
      }
      if (deps.some((d) => d !== 'ok')) continue
      if (step.heavy && heavyRunning >= heavySlots) continue
      if (step.heavy) heavyRunning += 1
      s.status = 'running'
      running += 1
      run(step).then(({ code, ms, logFile }) => {
        if (step.heavy) heavyRunning -= 1
        let status = code === 0 ? 'ok' : 'fail'
        const note = status === 'fail' && step.tolerate ? step.tolerate(stripAnsi(fs.readFileSync(logFile, 'utf8'))) : null
        if (note) status = 'ok'
        Object.assign(s, { status, code, ms, logFile, note })
        if (status === 'fail') failed = true
        tick()
      })
    }
    if (running === 0 && steps.every((step) => state.get(step.id).status !== 'pending')) resolveAll()
    else if (running === 0) {
      // Nothing can start any more (should not happen): mark the rest skipped.
      for (const step of steps) if (state.get(step.id).status === 'pending') state.get(step.id).status = 'skip'
      resolveAll()
    }
  }
  tick()
})

// ---------------------------------------------------------------------------------------------------------------------
// Summary

const wall = Date.now() - started
console.log('')
console.log(`verify ${changedMode ? `--changed ${base}` : '(full)'}: ${failed ? 'FAILED' : 'OK'} in ${seconds(wall)}`)
for (const step of steps) {
  const s = state.get(step.id)
  const label = { ok: 'OK  ', fail: 'FAIL', skip: 'SKIP' }[s.status] ?? s.status
  console.log(`${label} ${step.id.padEnd(24)} ${s.ms !== undefined ? seconds(s.ms).padStart(8) : '       -'}`)
  if (!s.logFile) continue
  const log = stripAnsi(fs.readFileSync(s.logFile, 'utf8'))
  const details = step.parse ? step.parse(log) : []
  if (s.note) console.log(`       ${s.note}`)
  for (const line of details) console.log(`       ${line}`)
  if (s.status === 'fail' && !details.some((line) => line.startsWith('failing') || line.startsWith('ERROR') || line.startsWith('  '))) {
    for (const line of errorLines(log)) console.log(`     ${line}`)
  }
}
console.log(`logs: ${LOG_DIR}`)
for (const step of steps) {
  const s = state.get(step.id)
  if (s.status === 'fail') console.log(`  ${step.id}: ${s.logFile}`)
}
process.exit(failed ? 1 : 0)
