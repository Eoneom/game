# CLAUDE.md

Guidance for Claude (and any coding agent) working in this repository. Read it before changing anything.

## What this is

**eoneom**: a post-collapse multiplayer strategy game in the browser: cities, troops, a world map of cells, factions, alliances, world events. A live alpha runs at https://eoneom.kroustille.com.

The repository is **public**.

- **Domain vocabulary**: [`CONTEXT.md`](CONTEXT.md). Use its terms and avoid the ones it lists under « Avoid ».
- **Feature specs**: [`specs/`](specs/README.md), one folder per slice (`specs/<NNN>-<name>/spec.md`). A spec's status reflects what is on `main`.
- **Deploy and operations**: [`docs/deploy.md`](docs/deploy.md).

## Layout

Yarn 4 monorepo (node-modules linker).

| Path | What |
| --- | --- |
| `apps/server` | Express API, WebSocket, Kysely + Postgres, pg-boss jobs, pino logs. Hexagonal layout, described below. |
| `apps/web` | React, TanStack Router and Query, Tailwind v4, Konva map, vitest. |
| `packages/api-client` | Typed HTTP client. It re-exports server core types through `@server-core/*`. |
| `specs/` | Slice specs. |
| `deploy/`, `Dockerfile`, `.github/workflows/` | Production image, compose file, CI and deploy. |

### Server: `apps/server/src`

- **`core/`**: pure domain (rules, formulas, entities, constants).
  - No I/O and no `Factory`.
  - Imports use the `#core/...` alias.
  - Core files that the web also imports through `@server-core/...` must import their neighbours with **relative paths**, because the web has no `#core` alias.
- **`app/`**: commands (writes), queries (reads), ports, services, the event bus. Infrastructure is reached through `Factory` (`app/factory.ts`) and ports.
  - Feature ports live in `app/service/<feature>/`; their in-memory doubles in `app/test-support/neutral/`.
- **`adapter/`**: infrastructure only: database (repositories, `migrations/`), job queue (pg-boss queues and workers), logger, lock, rate limiter, crypto random source.
- **`web/`**: HTTP handlers, router, WebSocket. Handlers go through `app/` commands and queries.
- **`wiring.ts`**: the composition root. `wireServer()` registers the adapters in `Factory`; the server entry, the scripts and the vitest setup call it first.
- **Layer rules** (slice 073): `web` → `app` → `core`; `adapter` → `app` ports and `core`. ESLint fails on a forbidden import.
- **Vocabulary** (code terms):
  - **Port**: an interface in `app/port/` that `app/` calls and something else implements (not « gateway »).
  - **Infrastructure adapter**: an `adapter/` class that implements a port with the database, the job queue, the clock, crypto, the logger or the filesystem (not « engine »).
  - **Feature port**: a port one feature offers another, in `app/service/<feature>/engine.ts` (not « engine adapter »).
  - **Neutral port**: the in-memory double of a feature port that specs bind by default (not « stub »).
  - **Composition root**: `src/wiring.ts`, the one place that picks the adapters (not « bootstrap »).
  - **Read model**: a `core/<feature>/view.ts` type that a query returns and the API client re-exports (not « DTO »).

### Web: `apps/web/src`

- **`modules/<feature>/`**: screens, hooks and translations per feature.
- **`ui/`**: shared components. Reuse them, don't re-create them:
  - `CoordinatesLink`, `ResourceList` / `ResourceAmount`, `ConfirmButton`, `IconButton`;
  - `GameTime`, `EntityLink`, `AllianceLink`, `Loading` / `EmptyState`.
- **`helpers/`**: `formatDuration` (`compact` / `precise` / `clock`) in `duration.ts`; French number formats in `number.ts`.
- **`routes/`**: file routes, generated into `routeTree.gen.ts` by `scripts/router-generate.cjs`.
  - Screens live in `*.lazy.tsx` files, so the logged-out landing page stays small. Slice 072 enforces a **≤ 200 kB gzip** budget in the web build.
- **Guard tests that must stay green**: `ui/consistency-guard.test.ts`, `ui/a11y-guard.test.ts`, `ui/a11y.test.tsx`, `ui/palette-contrast.test.ts`.

## Commands

```bash
yarn install
yarn dev                 # build api-client + server, run API and web with hot reload
yarn client:build        # build @eoneom/api-client (needed before server/web builds and tests)
yarn build               # production build of all workspaces (includes the web bundle budget)
CI=true yarn server:test # server tests
yarn web:test            # web tests
yarn typecheck           # tsc --noEmit for server, web and api-client
yarn lint                # ESLint (flat config at the root)
yarn knip                # unused files, dependencies and exports (knip.jsonc)
yarn verify              # the whole « done » chain, steps in parallel, compact summary (logs in a temp folder)
yarn verify:changed [base] # inner loop: tests related to the changed files, typecheck, ESLint on them (base: HEAD)
yarn db:roundtrip [NNNNN] # a migration up, down, up on a throwaway postgres:16 with synthetic data, timed
yarn content:guard       # denylisted terms (~/.config/eoneom/denylist.txt) in changes and unpushed commits
scripts/new-migrations.sh [base]   # migration files added since base (origin/main): a production backup is due
scripts/watch-deploy.sh [sha]      # watch the deploy run of a pushed commit, then the live readiness
scripts/integrate-worktree.sh <path> # apply an agent worktree's changes here, auto-resolving doc conflicts
```

- **Local Postgres**: `docker compose -f containers/docker-compose.yml up -d`, then `yarn workspace @eoneom/server db:migrate`.
- **Done means**: build, server tests, web tests, typecheck, lint and knip all pass. CI runs them on every push and blocks the deploy otherwise.

## Working rules

- **Commit directly on `main`.** No branches and no pull requests. Use conventional commits (`feat:`, `fix:`, `perf:`, `docs(specs):` …).
- **Every push to `main` deploys production.** Specs and docs are ignored by the deploy workflow.
- **Before pushing:** verify the work fully (see **Done means** above). Push verified work as it is ready.
- **Before anything that could lose live data:** ask the owner first (resets, destructive migrations, data fixes that delete rows).
- **Before deploying a migration:** back up the production database.
- **Never commit** `apps/server/.env` or anything under `.claude/worktrees/`. A project hook (`.claude/hooks/block-env-commit.mjs`, wired in `.claude/settings.json`) refuses git commands that stage or commit a `.env` file; only `.env.example` files are tracked.
- **Don't run the game locally** (dev server, game server) unless the owner asks. Tests and builds are fine.

## Content rules

- **Never name or compare to other games**, anywhere: specs, docs, UI text, comments, commits.
- **Never write real player names** (players of the live alpha) in specs, docs or tests: the repository is public. Use generic examples.
  - A project hook (`.claude/hooks/block-denylisted-content.mjs`) runs `scripts/content-guard.mjs` before every `git commit` and `git push`: it refuses terms of the private denylist (`~/.config/eoneom/denylist.txt`, never in the repository) in the working tree, the unpushed commits and the commit message.
- **UI text is French.** Code, specs and docs are in English, except quoted UI copy (« … »).
- The owner writes in French: answer in French.

## Database migrations

Migrations live in `apps/server/src/adapter/database/migrations/`, as `000NN_name.ts`, numbered after the latest one.

- **Preserve data.** A migration runs inside the migrator's transaction. `down` must work too.
- **Never import app code** in a migration. Data that needs app logic goes in a boot **data step**, run once through the `data_backfill` table.
- **Test up, down, up** on a scratch copy of the local database: `docker exec postgres createdb -U eoneom -T eoneom eoneom_scratchNNN`, then drop it afterwards. Never modify the shared local database for a test.

## Specs

- **New spec**: use the `write-spec` skill.
- **Implementing a spec**: use the `implement-slice` skill.
- **Shipping**: use the `ship-slice` skill.
- **After implementing**, update:
  - the spec's status line and its « Implementation notes » (with deviations);
  - the vocabulary in `CONTEXT.md`;
  - then run `yarn specs:index`: it regenerates the README table and the « Later slices » blocks in the specs that « Updates to other specs » names. Never edit those generated parts or append sections to other specs by hand; `yarn specs:check` fails when they are stale.
