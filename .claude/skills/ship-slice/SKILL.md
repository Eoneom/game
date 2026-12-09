---
name: ship-slice
description: Verify, commit, push and watch the production deploy of finished eoneom work, usually a slice implemented with implement-slice. Includes a production backup before migrations and post-deploy checks. Use when work in the tree is ready to go live.
---

# Ship a slice

Every push to `main` deploys the live alpha. This skill is the gate.

## 1. Verify yourself

Don't rely on an agent's report. Run `yarn verify` (≈75 s, in the background): every check of « Done means » plus the content guard and `specs:check`, with a one-line-per-step summary. Stop on any failure and fix it, or send it back.

Also check:
- `git status --short`: nothing unexpected, no `apps/server/.env`, nothing under `.claude/worktrees/`;
- `git diff`: no other game names and no real player names (the repository is public). The content guard checks the private denylist; read the diff for the rest;
- the migration, if any: `yarn db:roundtrip` passes (up, down, up, no warning), data is preserved, no app-code import.

## 2. Production backup

`scripts/new-migrations.sh` lists the migration files the push adds compared to `origin/main`. When it prints anything, or when the push changes how stocks, troops or other player data are written, back up the production database first, with the `backup.sh <what>` script of the local `prod-check` skill.

If the push can **lose live data** (reset, destructive migration, data fix that deletes rows), ask the owner before going further.

## 3. Commit and push

- Commit directly on `main` with a conventional message:
  - `feat:`, `fix:` or `perf:`, with the slice number in the subject, for example `feat: occupation, militia and revolt (070)`;
  - a body that says what changed and why;
  - the attribution line the session requires.
- If other work is in progress in the tree, commit only this work with pathspecs.
- Push: `git push origin main`.

## 4. Watch the deploy

```bash
scripts/watch-deploy.sh <sha>
```

Run it in the background. Don't poll by hand. It waits for the deploy run of the commit, prints each job's conclusion, then waits until readiness answers 200 and `/version.json` names the commit. A specs/docs-only commit starts no deploy (`paths-ignore`): the script says so and exits 0. Non-zero exit: `gh run view <id> --log-failed`.

## 5. Check production

Run the `after-deploy.sh [minutes] [queue-prefix…]` script of the local `prod-check` skill (minutes since the restart, the feature's job queues as prefixes). It must show:
- the migration applied;
- the boot data steps run once;
- zero `level` 50/60 lines in the server logs since the restart;
- every eoneom container up, the feature's jobs in sane states, readiness 200.

Then check with the same skill that the feature's own data looks right.

For performance work, measure the same sample before and after.

## 6. Report to the owner, in French

- what is live;
- what was checked in production, and what was not (for example, not seen in a browser);
- anything that changes for players right away.
