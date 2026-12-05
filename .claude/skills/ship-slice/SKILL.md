---
name: ship-slice
description: Verify, commit, push and watch the production deploy of finished eoneom work, usually a slice implemented with implement-slice. Includes a production backup before migrations and post-deploy checks. Use when work in the tree is ready to go live.
---

# Ship a slice

Every push to `main` deploys the live alpha. This skill is the gate.

## 1. Verify yourself

Don't rely on an agent's report. Run every check:

```bash
yarn client:build && yarn build
CI=true yarn server:test
yarn web:test
yarn typecheck
yarn lint
yarn knip
```

Run them in the background when long. Stop on any failure and fix it, or send it back.

Also check:
- `git status --short`: nothing unexpected, no `apps/server/.env`, nothing under `.claude/worktrees/`;
- `git diff`: no other game names and no real player names (the repository is public);
- the migration, if any: preserves data, `down` works, no app-code import.

## 2. Production backup

When the push carries a **migration**, or changes how stocks, troops or other player data are written, back up the production database first. Use the local `prod-check` skill.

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
id=$(gh run list --branch main --limit 1 --json databaseId,headSha --jq '.[0] | select(.headSha | startswith("<sha>")) | .databaseId')
gh run watch $id --exit-status --interval 30
curl -s -o /dev/null -w '%{http_code}\n' https://eoneom.kroustille.com/api/v1/health/ready
```

Run it in the background. Don't poll by hand.

## 5. Check production

Use the `prod-check` skill:
- the migration is applied;
- boot data steps ran once;
- zero `level` 50/60 lines in the server logs since the restart;
- the feature's own data looks right.

For performance work, measure the same sample before and after.

## 6. Report to the owner, in French

- what is live;
- what was checked in production, and what was not (for example, not seen in a browser);
- anything that changes for players right away.
