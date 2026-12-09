#!/usr/bin/env node
// PreToolUse hook (Bash): before any `git commit` or `git push`, run the content guard (scripts/content-guard.mjs) and
// refuse the command when the working tree, the unpushed commits or the command itself (its commit message) holds a
// term of the private denylist. The repository is public. The guard scans the whole working tree, not only the index,
// because one command often does `git add -A && git commit …`.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const deny = (reason) => {
  process.stdout.write(JSON.stringify({
    hookSpecificOutput: {
      hookEventName: 'PreToolUse',
      permissionDecision: 'deny',
      permissionDecisionReason: reason,
    },
  }))
  process.exit(0)
}

let input = ''
for await (const chunk of process.stdin) input += chunk
let payload
try {
  payload = JSON.parse(input)
} catch {
  process.exit(0)
}

const command = payload?.tool_input?.command ?? ''
if (!/\bgit\b[^;&|]*\b(commit|push)\b/.test(command)) process.exit(0)

const cwd = payload.cwd || process.env.CLAUDE_PROJECT_DIR || process.cwd()
const projectDir = process.env.CLAUDE_PROJECT_DIR || cwd
const guard = [ cwd, projectDir ]
  .map((dir) => path.join(dir, 'scripts', 'content-guard.mjs'))
  .find((file) => fs.existsSync(file))
if (!guard) process.exit(0)

try {
  execFileSync(process.execPath, [ guard, '--text-stdin' ], {
    cwd,
    input: command,
    encoding: 'utf8',
    stdio: [ 'pipe', 'pipe', 'pipe' ],
    timeout: 25_000,
  })
} catch (error) {
  const output = `${error.stdout ?? ''}${error.stderr ?? ''}`.trim()
  if (error.status === 1) {
    deny(`Commande refusée : le contenu à commiter ou pousser contient un terme de la liste privée (dépôt public).\n${output}\nRetire ces termes (noms réels de joueurs, noms d'autres jeux, e-mail du propriétaire) puis relance.`)
  }
  deny(`Commande refusée : le garde de contenu a échoué (${error.status ?? error.signal ?? error.code}). ${output}`.trim())
}
process.exit(0)
