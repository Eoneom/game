#!/usr/bin/env node
// PreToolUse hook (Bash): refuse any git command that would stage or commit
// an environment file (.env, .env.local, apps/server/.env…). Only
// `.env.example` files may be tracked. The repository is public.
import { execFileSync } from 'node:child_process'

const ENV_FILE = /(?<=^|[\s'"=])(?:[^\s'"=;|&]*\/)?\.env(?:\.[\w.-]+)?(?=$|[\s'";|&)])/g

const deny = (reason) => {
  process.stdout.write(JSON.stringify({
    hookSpecificOutput: {
      hookEventName: 'PreToolUse',
      permissionDecision: 'deny',
      permissionDecisionReason: `${reason} Les fichiers .env ne doivent jamais être commités (dépôt public). Seuls les .env.example sont suivis.`,
    },
  }))
  process.exit(0)
}

const isEnvPath = (path) => {
  const base = path.split('/').pop()
  return /^\.env(\..+)?$/.test(base) && !base.endsWith('.example')
}

const git = (cwd, args) => {
  try {
    return execFileSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] })
  } catch {
    return ''
  }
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
if (!/\bgit\b/.test(command)) process.exit(0)

const stages = /\bgit\b[^;&|]*\b(add|stage|commit|update-index)\b/.test(command)
if (!stages) process.exit(0)

// Commit messages may mention .env: drop heredoc bodies and -m/--message
// arguments before looking for paths.
const scanned = command
  .replace(/<<-?\s*['"]?(\w+)['"]?[\s\S]*?\n\s*\1\b/g, ' ')
  .replace(/(\s)(-m|--message|-F|--file)(=|\s+)("(?:[^"\\]|\\.)*"|'[^']*'|\S+)/g, '$1')

// 1. An env file named explicitly in a staging or commit command.
const named = [...scanned.matchAll(ENV_FILE)]
  .map((m) => m[0])
  .filter((p) => !p.endsWith('.example'))
if (named.length > 0) deny(`Commande refusée : elle vise ${named.join(', ')}.`)

const cwd = payload.cwd || process.env.CLAUDE_PROJECT_DIR || process.cwd()

// 2. A forced add (-f / --force) could pull an ignored env file in.
if (/\bgit\b[^;&|]*\badd\b[^;&|]*\s(-f|--force|-[a-zA-Z]*f[a-zA-Z]*)(\s|$)/.test(command)) {
  const ignored = git(cwd, ['ls-files', '--others', '--ignored', '--exclude-standard', '--', '*.env', '*.env.*'])
    .split('\n')
    .filter(isEnvPath)
  if (ignored.length > 0) deny(`git add forcé refusé : il pourrait indexer ${ignored.join(', ')}.`)
}

// 3. A commit while an env file is already staged.
if (/\bgit\b[^;&|]*\bcommit\b/.test(command)) {
  const staged = git(cwd, ['diff', '--cached', '--name-only']).split('\n').filter(isEnvPath)
  if (staged.length > 0) deny(`Commit refusé : ${staged.join(', ')} est indexé (git restore --staged <fichier>).`)
}

process.exit(0)
