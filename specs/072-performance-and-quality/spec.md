# Slice 072 — Performance et qualité

**Status**: Pushes 1–2 implemented on `main` (§1, §2, §3, §4, §7); pushes 3–4 planned.

## Summary

The live alpha runs comfortably today. But a code and production review (2026-12-05) found costs that grow with every player, and checks that exist only by hand. This slice removes them without changing gameplay:

1. **Job retention**: the job queue keeps 182,000 finished jobs for 7 days; most are 5-second gather pulses.
2. **Logs**: a hard-coded `info` level and per-pulse lines fill Docker's 50 MB rotation in about 6 hours.
3. **Indexes**: the hottest game tables have almost nothing but their primary key.
4. **Gather pulse**: every 5 s each settlement reloads everything its production depends on, one row at a time.
5. **Web bundle**: one 1.6 MB script, loaded even by the logged-out landing page.
6. **Type checking and lint**: CI checks neither. 89 type errors live on `main`, and the server's lint script is broken.
7. **Dead code**: unused files, dependencies and exports.

There are **no gameplay, balance or text changes**: every number a player sees stays the same.

**Depends on**:
- [`006`](../006-city-lifecycle-gathering/spec.md) (gathering);
- [`018`](../018-app-composition-jobs/spec.md) (jobs);
- [`019`](../019-web-shell-routing/spec.md) (web routing);
- [`062`](../062-alpha-hardening/spec.md) (deploy, logs);
- [`070`](../070-occupation/spec.md) (tribute in the gather);
- [`071`](../071-drifting-weather/spec.md) (storm multiplier read at the pulse instant).

## Baseline (production, 2026-12-05)

4 cities, 16 outposts, 1 vCPU, 2 GB RAM.

| Measure | Value | How |
| --- | --- | --- |
| Database transactions | ~1,500 / min | `pg_stat_database.xact_commit + xact_rollback`, two samples 60 s apart |
| Table accesses | `job_common` 1,482, `building` 873, `cell` 655, `cell_improvement` 490, `player` 452, `technology` 443, `resource_stock` 393 / min | `pg_stat_user_tables.seq_scan + idx_scan`, same sampling |
| Queries per city gather | about 40: `city.get` × 4, `building.getLevel` × 20, `cell` × 3, technologies × 3, relic effects × 2, stock, tribute… | Read from `cityGather` → `AppService` |
| pg-boss `job_common` | 181,937 rows, 51 MB (the largest table); 158,000 of them are `*.resources.gather` | `pgboss.job` grouped by name and state |
| Rows read by scans on `job_common` | 1.5 billion since the statistics started | `seq_tup_read` |
| Indexes on `building`, `technology`, `troop`, `report` | primary key only | `pg_indexes` |
| Server log volume | ~30,000 lines / hour, two thirds of them gather and event-bus lines | `docker logs --since 60m` |
| Log history kept | about 6 h (`json-file`, 5 × 10 MB) | `docker inspect` |
| Web JavaScript | 1 file, 1,640 kB (472 kB gzip) | `apps/web/dist/assets` |
| Type errors on `main` | server 40, web 49 | `tsc --noEmit` |
| Lint | `yarn workspace @eoneom/server lint` fails: no `eslint.config.*` (ESLint 10) | — |
| knip | 2 unused files, 3 unused dependencies, 52 unused exports, 134 unused exported types | `yarn knip` |

The gather cost is linear in settlements: 100 players would multiply it by about 25 on the same single core.

## Decisions (locked)

| Topic | Decision |
| --- | --- |
| Scope | Performance and tooling only. No gameplay, balance, text or API shape change. |
| Delivery | Four pushes, in the order of §8, so a regression points at one part. |
| Gather | Bulk loading: a fixed number of queries per pulse, whatever the settlement count. Production stays recomputed at every pulse, with no rate cache to invalidate: the storm drifts (071) and the tribute (070) depends on the instant. |
| Parity | The bulk pulse must give exactly the same stocks and tribute as today's per-settlement path. A parity test is written against the current code before it is replaced. |
| Job retention | Finished jobs of high-frequency queues are deleted after 1 h; the other queues keep pg-boss's 7 days. |
| Logs | A `LOG_LEVEL` variable (default `info`). Per-pulse lines move to `debug`. Warnings and errors are unchanged. |
| Indexes | One migration `00044_hot_indexes`. Every index must be used by a real repository query (EXPLAIN on a scratch copy). |
| Web | Route-level code splitting. Admin, the map (Konva) and the combat simulator load only when visited. |
| CI | Type checking, lint and knip run in CI and fail the build. The manual "≤ 49 / ≤ 40" baselines disappear: the target is 0. |
| Out of scope | Splitting `core/player/system/goal/generator.ts` (2,338 lines) and `apply-battle-outcomes.ts` (1,020): see Follow-ups. |

## 1. Job retention

- At boot, after `createQueue`, call `boss.updateQueue(name, { deleteAfterSeconds: 3600 })` for the high-frequency queues.
  - `createQueue` never changes an existing queue, so `updateQueue` is what applies the option to the live database.
  - It is idempotent.
- **High-frequency queues:**
  - `city.resources.gather`, `outpost.resources.gather`;
  - `player.system.tick`, `guild.tick`, `world-event.tick`, `occupation.tick`, `route.check`;
  - `territory.passage`, `field.encounter`;
  - any other self-rescheduling queue that runs more than once an hour.
- **Other queues** keep the default 7 days: movement finish, building, research, recruitment, reports cleanup and so on. They are rare and useful when investigating.
- pg-boss's own maintenance then deletes the old rows. No migration is needed.
- **Expected:** `job_common` under 10,000 rows within the hour after deploy.
- `findJobs` calls that only need pending jobs pass `queued: true`, so they read the partial index `job_common_i5`. Calls that need the active state too keep their filter.

## 2. Logs

- **`LOG_LEVEL`:** `adapter/logger.ts` reads it (`trace` … `fatal`, default `info`) for stdout. It is documented in `docs/deploy.md` and `.env.example`.
- **Moved to `debug`:**
  - the per-settlement lines of `city:gather` and `outpost:gather`;
  - the `progress-gather-all` lines;
  - the « schedule … » lines of self-rescheduling queues;
  - the `event-bus` line of high-frequency events (`CityResourcesGathered`, `OutpostResourcesGathered` and any event emitted on every pulse);
  - the « run » line of commands called on every pulse.
- **Unchanged:** state changes (battles, transitions, migrations, boot steps), warnings and errors stay at `info` or above.
- **Target:** under 3,000 lines per hour at `info` with today's players, so the 50 MB rotation holds several days.
- **Docker rotation:** unchanged (5 × 10 MB). Raising it is an ops choice, noted in `docs/deploy.md`.

## 3. Indexes

Migration `00044_hot_indexes` uses plain `CREATE INDEX IF NOT EXISTS` inside the migrator's transaction. The tables are small, so the lock lasts milliseconds, and `CONCURRENTLY` cannot run in a transaction. `down` drops them.

These are the candidates, from the `where` columns of the repositories. Each must be confirmed by `EXPLAIN` of the real query on a scratch copy; an index no query uses is left out.

| Table | Index | Queries |
| --- | --- | --- |
| `building` | `(city_id, code)` | levels of a city, one code of a city |
| `technology` | `(player_id, code)` | levels of a player |
| `troop` | `(cell_id)`, `(player_id)`, `(movement_id) WHERE movement_id IS NOT NULL` | stacks on a cell, a player's troops, a movement's troops |
| `report` | `(player_id, recorded_at DESC)`, `(player_id) WHERE NOT was_read` | report list, unread count |
| `movement` | `(player_id)` | a player's movements |
| `defense` | `(city_id, code)` | a city's defenses |

Foreign keys used in joins elsewhere (`queue`, `report_*` detail tables, `relic_copy`, `cell_improvement`) are checked the same way and indexed when a hot query needs it.

## 4. Gather pulse

### 4.1 Today

`progressGatherAllCities` runs `cityGather` for every city in parallel. Each call reloads:
- the city, four times;
- each building level separately, about 20 queries;
- the cell, several times;
- the technologies and the relic effects, more than once;
- the stock;
- the occupation.

Outposts follow the same pattern. The numbers are right; the loading is the problem.

### 4.2 Target

1. **Pure computation.** The production, energy and warehouse formulas now in `AppService` become pure functions of an explicit input. They move to `core/production/` (or the closest existing core module), with no `Factory` and no I/O.
   - The input is building levels, technology levels, faction, relic effects, cell coefficient and improvements, energy consumers, occupation state, and the storm multiplier.
   - The output is the earnings per second, the energy breakdown, the warehouse capacity, and the production breakdown lines.
2. **Bulk loader.** A loader in `app/service/production.ts` builds the inputs for **a set of** cities or outposts. It makes one query per kind of data:
   - all buildings of these cities;
   - all technologies of their players;
   - the players' factions;
   - relic effects for these players;
   - their cells, coefficients and improvements;
   - their stocks;
   - the open occupations on these places.
   
   The storm multiplier is read from the in-memory cache at the pulse instant (071).
3. **Pulse.** `progressGatherAllCities` / `progressGatherAllPermanentOutposts`:
   - load the inputs for all settlements once;
   - compute each new stock;
   - collect tribute only for occupied places;
   - write every changed stock with **one** bulk `UPDATE … FROM (VALUES …)`, in one transaction;
   - then emit the events as today.
   
   **Target:** at most about 15 queries per pulse for cities, and as many for outposts, whatever their number.
4. **Single-settlement reads.** HTTP reads (city page, production breakdown, energy, warehouses) call the same loader with one id and the same pure functions. They need a handful of queries instead of about 40, and the numbers are identical to the pulse's.
5. **`AppService` split.** The production, energy and warehouse code leaves `app/service.ts` with the move. Requirement levels move next to the requirement code. `AppService` keeps the rest, smaller, and callers are updated. No behaviour change.

### 4.3 Parity

Before anything is replaced, the current per-settlement path computes reference stocks and tribute for a fixture world. That reference is stored in the test. The world covers:
- several players and factions;
- varied buildings and technologies;
- a relic production effect;
- an energy deficit;
- a full warehouse;
- a storm over one city;
- an occupied city with each tribute policy;
- a permanent outpost.

The bulk pulse must reproduce it to the unit, and the single-city HTTP reads must match it too.

### 4.4 Measured after deploy

The same 60-second sampling as the baseline, with the same players, should show:
- `building` accesses dropping from ~870 to under 50 per minute;
- transactions dropping from ~1,500 to under 400 per minute.

The implementation notes record the real numbers.

## 5. Web code splitting

- **Route-level splitting.** Routes are generated by `scripts/router-generate.cjs`, not the TanStack Vite plugin. Use lazy route components (`createLazyFileRoute` / `.lazy.tsx`, or `lazyRouteComponent`) for the heavy screens, or move to the official plugin with `autoCodeSplitting` if the generator allows it. The implementation picks the simpler of the two and notes why.
- **Chunks:**
  - **entry** (shell, landing, auth): the landing page and login load **≤ 200 kB gzip** of JavaScript;
  - **game shell** (dock, header, city dashboard);
  - **map** (Konva and the map module), loaded with the map route;
  - **admin** (operator console, combat simulator, observability), loaded only on admin routes;
  - shared vendor chunks, as the bundler decides.
- **Preloading** of the next likely route (the dashboard after login, the map from the dock) keeps navigation instant.
- **Unchanged:** `version.json` and « Nouvelle version disponible » (062) work as before.
- **The chunk-size warning** is gone or justified.
- **Expected numbers** are recorded in the implementation notes: chunk sizes before and after, and the landing page's total gzip size.

## 6. Type checking and lint

1. **Fix all type errors:**
   - server: 32 in `app/test-support/exploration.ts` (missing names), plus 8 others, among them response typing in five handlers and `router.ts`;
   - web: 31 in two admin `.spec.ts` files (vitest globals), 6 in `reportWebVitals.ts` (unused, removed in §7), plus about a dozen others.
   
   Fixes are real type fixes: no `any`, `@ts-ignore` or `@ts-expect-error` unless the implementation notes explain it.
2. **Scripts:**
   - `typecheck` in `apps/server`, `apps/web` and `packages/api-client` (`tsc --noEmit`);
   - root `yarn typecheck` running all three.
3. **Lint:**
   - one ESLint 10 flat config (`eslint.config.js`) at the root for the server and the web, with typescript-eslint;
   - at least `no-floating-promises`, `no-misused-promises`, `await-thenable` and `no-unused-vars`, plus the React hooks rules for the web;
   - the existing style rules are kept where a config history exists (`git log` for the old `.eslintrc`);
   - existing violations are fixed. A rule may be turned off for a file only with a comment saying why.
   
   A floating promise in a job worker is a real bug class here: a rejected command with nothing awaiting it is lost silently.
4. **CI** (`ci.yml`) runs `yarn typecheck`, `yarn lint` and `yarn knip`, and fails on any finding. Deploy depends on CI as today.

## 7. Dead code

- Remove what knip reports as truly unused:
  - `apps/web/src/helpers/url.ts` and `apps/web/src/reportWebVitals.ts`;
  - the `web-vitals`, `@fontsource/oxanium` and `@types/uuid` dependencies, after checking each;
  - the 52 unused exports;
  - the unused exported types, or `export` dropped when the type is used locally.
- `knip.json` lists the real false positives with a reason each:
  - migrations, loaded by the migrator;
  - `tailwindcss`, used by `@tailwindcss/vite`;
  - `@tanstack/router-cli` when the generator script needs it;
  - the unlisted `esbuild` and `@vitest/coverage-v8`, which are added to their `package.json`.
- Target: `yarn knip` reports nothing.

## 8. Delivery order

| Push | Content | Risk |
| --- | --- | --- |
| 1 | §1 retention, §2 logs, §3 indexes (migration `00044`, production backup first), §7 dead code | Low |
| 2 | §4 gather pulse and `AppService` split, with the parity test | Medium: production numbers. Parity test, then production sampling after deploy. |
| 3 | §5 web code splitting | Low to medium: lazy routes, checked by tests and a production smoke check of the main routes |
| 4 | §6 type fixes, typecheck and lint in CI | Low: tooling |

Each push passes the full suite. After each deploy, the orchestrator samples production as in the baseline and checks the logs for errors.

## Testing

| Area | Cases |
| --- | --- |
| Retention | The listed queues get `deleteAfterSeconds` 3600 at boot, idempotently; the others are untouched. |
| Logs | `LOG_LEVEL` honoured, default `info`; a gather pulse writes no `info` line; an error is still logged. |
| Indexes | Migration up, down, up on a scratch copy. `EXPLAIN` of each targeted query uses its index on a copy with enough rows. |
| Gather | Parity (§4.3) for cities and outposts. Query count per pulse is constant from 1 to 50 cities, counted with a Kysely query hook in a test. Bulk update writes only changed stocks. Tribute only for occupied places. The storm read at the pulse instant. |
| HTTP reads | City and outpost earnings, energy and production breakdown equal the pulse's numbers for the fixture world. |
| Web | Every route still renders (existing tests). Lazy routes resolve. The landing bundle stays under the budget, checked by a build-size test or script in CI. |
| CI | The new steps run, and a deliberate type error, floating promise or unused export fails them (checked once by hand, written in the notes). |

## Follow-ups (not in this slice)

- Split `core/player/system/goal/generator.ts` (2,338 lines) by goal family.
- Split `apply-battle-outcomes.ts` (1,020 lines) by settlement kind and outcome.
- Raise the Docker log rotation, or ship logs off the VPS.
- Revisit the pg-boss polling interval of rare queues (about 1,500 `job_common` accesses per minute come mostly from polling).

## Numbers confirmed on review

1. 1 h retention for high-frequency queues; 7 days for the rest.
2. Under 3,000 log lines per hour at `info`.
3. Landing page ≤ 200 kB gzip of JavaScript.
4. Gather: about 15 queries per pulse at most, recomputed every pulse, no rate cache.
5. CI fails on any type error, lint error or knip finding.

## Implementation notes — push 1

Push 1 covers §1, §2, §3 and §7. Pushes 2–4 (gather pulse, web code splitting, type checking and lint in CI) are not started.

### §1 Job retention

`adapter/job-queue/retention.ts`, called by `JobQueue.start()` after every `createQueue`.

**Queues with 1 h retention** (`SHORT_RETENTION_QUEUES`, pace at `GAME_TIME_SCALE=1`):

| Queue | Pace | Finished rows in production (2026-12-05) |
| --- | --- | --- |
| `city.resources.gather` | every 5 s | 79,151 |
| `outpost.resources.gather` | every 5 s | 79,172 |
| `player.system.tick` | every minute | 7,927 |
| `guild.tick` | every minute | 7,967 |
| `world-event.tick` | every 5 min | 1,605 |
| `route.check` | every 5 min | 1,605 |
| `occupation.tick` | every 10 game minutes | 231 |
| `world.sites.maintain` | every 30 min (the only other self-rescheduling queue running more than once an hour) | 268 |
| `territory.passage` | one per movement crossing a territory | 0 |
| `field.encounter` | one per crossing in the field | 0 |

Every other queue keeps 7 days. Hourly (`ranking.compute`, `exchange.order.expire`) and daily (`communication.*.cleanup*`, `auth.session.purge`, `guild.boost-fade`) self-rescheduling queues run at most once an hour.

**Deviations**

- **Rows carry their own retention.** pg-boss copies `deleteAfterSeconds` into each job row when the job is created. `updateQueue` changes only the queue row, so the ~170,000 finished jobs already there would still wait their 7 days.
  - At boot, one `UPDATE pgboss.job SET deletion_seconds = 3600` also covers the finished jobs (`state > 'active'`) of the listed queues that still carry more.
  - pg-boss's own maintenance then deletes them.
  - The update is idempotent: after the first boot it matches nothing.
  - If it fails, boot goes on with a warning, and the old jobs age out after their 7 days.
- **Maintenance interval.** pg-boss runs its deletion once every 24 h by default (`maintenanceIntervalSeconds`), which would keep a whole day of gather jobs whatever the retention. It is set to 300 s.
  - At steady state, the table then holds about 70 minutes of high-frequency jobs (~2,000 rows at today's pace) plus 7 days of rare ones (~5,000).
  - That is under the 10,000 target.
- **`queued: true`.**
  - The `cancel*` lookups already passed it.
  - `getPendingRouteCheck` (created/retry only) now passes it.
  - Every other `findJobs` also needs `active` (`getPending*`, `ensure*Scheduled`), so it keeps its filter.
  - The partial index `job_common_i5` has `NOT blocked` in its predicate, which `findJobs` never sends. On a scratch copy the planner reads `job_common_pkey (name, id)` and filters the state.
  - What makes these reads cheap is the retention: they read ~70 minutes of rows instead of 7 days.

### §2 Logs

**What changed**

- `adapter/logger.ts` reads `LOG_LEVEL` (`trace` … `fatal`, case-insensitive; empty or unknown means `info`) for stdout.
- The system tick file (`logs/system-tick.log`) keeps its `debug` stream whatever `LOG_LEVEL` says, so it holds the same lines as before.
- `LOG_LEVEL` is documented in `apps/server/.env.example`, the README, `docs/deploy.md`, and passed through `deploy/docker-compose.yml` (`${LOG_LEVEL:-info}`).

**Moved to `debug`**

- `runCommand(name, fn, { pulse: true })` writes its « run » line at `debug`. It is used by `city:gather`, `outpost:gather`, both `progress-gather-all`, `route:check`, `occupation:tick`, `world-event:plan`, `world-event:story-triggers` and `site:maintain`.
- The `progress-gather-all` lines.
- The « processing … » worker lines of the city and outpost gather, the system tick, the world event tick and the site maintenance.
- The « schedule … » lines of the city and outpost gather, the system tick and the site maintenance. The other high-frequency queues write no schedule line.
- The per-player `system player tick` line.
- The event-bus lines of `city:resources-gathered`, `outpost:resources-gathered` and `system-player:action-committed`. The last one is emitted for every system player at every tick, idle ones included; the actions it commits log their own lines.

**Kept at `info`**

- State changes, warnings and errors.
- `sites maintained`.
- `occupation:updated`: 6 per hour per occupation; it also carries the alerts.
- `system-player:stats-updated`: only after an action.
- The per-request « run » lines of queries and of `auth:authorize`. They are not pulse lines; they are most of what remains.

**Lines per hour at `info`**

| Source | Before | After |
| --- | --- | --- |
| City gather pulse: 4 lines + 2 per city, × 720 pulses | 8,640 (4 cities) | 0 |
| Outpost gather pulse: 4 lines + 2 per permanent outpost, × 720 | 25,920 (16 outposts) | 0 |
| System tick: 2 + 2 per system player, × 60 | 360 (2 system players) | 0 + one stats line per acting tick |
| World event tick: 3 × 12 | 36 | 0 |
| Route check: 1 per active route × 12 | 12 per route | 0 |
| Occupation tick: 2 per occupation × 6 | 12 per occupation | 6 per occupation |
| Site maintenance: 4 × 2 | 8 | 2 |
| Requests and state changes (not pulse) | ~2,050 | ~2,050 |
| **Total** | **~37,000 nominal** | **~2,100** |

- On the last hour of production logs (29,827 lines; pulses ran ~600 times an hour, not 720), the same classification leaves **2,066 lines**. That is 7 % of the volume and under the 3,000 target.
- The 50 MB rotation then holds about three days instead of six hours.
- About 1,600 of the remaining lines are the per-request « run » lines of queries and of `auth:authorize`.

### §3 Indexes

Migration `00044_hot_indexes`: plain `CREATE INDEX IF NOT EXISTS` in the migrator's transaction; `down` drops them.

**How the indexes were checked**

- The scratch copy `eoneom_scratch072` was migrated to `00043`.
- Synthetic rows were inserted with foreign keys off:
  - 2,000 players and 4,000 cities;
  - 100,000 `building`, 40,000 `technology` and 50,000 `troop` rows;
  - 100,000 `report` rows (10 % unread) with 200,000 `report_troop` rows;
  - 6,000 `movement` rows.
- After `ANALYZE`, each repository query was run with `EXPLAIN ANALYZE`, as Kysely compiles it, before and after `up`.
- The unread count was also run as a prepared statement with `$2 = false`, as node-pg sends it.

| Index | Query (repository) | Before | After |
| --- | --- | --- | --- |
| `building_city_code_idx (city_id, code)` | `building.list` | Seq Scan, 3.5 ms | Bitmap Index Scan, 0.12 ms |
| | `building.getLevel` / `getInCity` | Seq Scan, 2.6 ms | Index Scan, 0.018 ms |
| | `building.getTotalLevels` | Seq Scan, 3.2 ms | Bitmap Index Scan, 0.032 ms |
| | `guild.listRaisedCodes` | Seq Scan, 2.6 ms | Bitmap Index Scan, 0.021 ms |
| `technology_player_code_idx (player_id, code)` | `technology.list` | Seq Scan, 1.3 ms | Bitmap Index Scan, 0.070 ms |
| | `technology.getLevel` / `get` | Seq Scan, 0.97 ms | Index Scan, 0.013 ms |
| `troop_cell_idx (cell_id)` | `troop.listAllInCell` | Seq Scan, 2.0 ms | Bitmap Index Scan, 0.054 ms |
| | `troop.getInCell` / `listInCell` | Seq Scan, 1.4 ms | BitmapAnd of `troop_cell_idx` and `troop_player_idx`, 0.041 ms |
| `troop_player_idx (player_id)` | `troop.sumCountsByCodeForPlayer` | Seq Scan, 1.7 ms | Bitmap Index Scan, 0.10 ms |
| `troop_movement_idx (movement_id) WHERE movement_id IS NOT NULL` | `troop.listByMovement` | Seq Scan, 1.4 ms | Bitmap Index Scan, 0.033 ms |
| `report_player_recorded_idx (player_id, recorded_at DESC)` | `report.list` page (`ORDER BY recorded_at DESC LIMIT`) | Seq Scan + sort, 4.1 ms | Index Scan, 0.11 ms |
| | `report.list` total | Seq Scan, 2.8 ms | Index Only Scan, 0.025 ms |
| `report_player_unread_idx (player_id) WHERE NOT was_read` | `report.count` (unread), literal and prepared | Seq Scan, 3.5 ms | Index Only Scan, 0.027 ms |
| | `report.markAllAsRead` | Seq Scan, 3.9 ms | Bitmap Index Scan, 0.19 ms |
| `report_troop_report_idx (report_id)` | troops of every report loaded (`loadEntity`, `syncTroops`) | Seq Scan, 6.6 ms | Bitmap Index Scan, 0.032 ms |
| `movement_player_idx (player_id)` | `movement.list` | Seq Scan, 0.32 ms | Bitmap Index Scan, 0.034 ms |
| | `movement.countByPlayer` | Seq Scan, 0.32 ms | Bitmap Index Scan, 0.018 ms |

**Deviations from the candidate table**

- **`defense (city_id, code)` left out.** It already exists as the unique constraint `defense_city_id_code_unique`.
- **`report_troop (report_id)` added.** Every report loaded reads its troops by `report_id`, and the table had only its `id` key. In production it showed 4,166 sequential scans for 2,114 rows.
- **Foreign keys already covered:**
  - the queue tables, by their `(city_id | player_id, created_at)` indexes;
  - `relic_copy`, by `relic_copy_player_idx` and `relic_copy_city_idx`;
  - `cell_improvement`, by its primary key `(cell_id, resource)`;
  - the `report_*` detail tables, by their `report_id` primary keys.
- **Left out because no hot query needs them:**
  - `report_battle (battle_id)`, read only by `listAttackerLootByBattleIds` (14 scans in production);
  - `city`/`outpost (player_id)`, which hold a few rows per player.

**Timings and locks**

- On the scratch copy, migrator up / down / up took 1.17 s / 0.77 s / 1.05 s wall time, most of it `tsx` start-up.
- The nine `CREATE INDEX` statements alone took 221 ms in total, the slowest being 59 ms (`report_troop`, 200,000 rows).
- Production tables hold at most ~2,100 rows (`report`), so each lock lasts a few milliseconds.
- Migrations run at boot before the HTTP server and the job workers start, so nothing writes to these tables meanwhile.

### §7 Dead code

**Knip before** (with this push's two new exported types):
- 32 unused files: 30 migrations, `apps/web/src/helpers/url.ts` and `apps/web/src/reportWebVitals.ts`;
- 3 unused dependencies and 2 unused devDependencies;
- 2 unlisted dependencies;
- 52 unused exports and 136 unused exported types;
- 7 configuration hints.

**Knip after:** nothing.

**Removed**

- **Files:** `apps/web/src/helpers/url.ts` and `apps/web/src/reportWebVitals.ts`. This also removes the 6 web type errors of `reportWebVitals.ts`: the web count goes from 49 to 43, and the other 43 are unchanged.
- **Dependencies:**
  - `web-vitals`;
  - `@types/uuid` (`uuid` 14 ships its own types);
  - `@tanstack/router-cli`: `scripts/router-generate.cjs` uses `@tanstack/router-generator` directly and nothing calls `tsr`.
- **Added:** the unlisted `esbuild` (`apps/server/vite.config.ts` compiles the migrations with it) and `@vitest/coverage-v8` (web coverage), with the versions already installed (0.28.1, 4.1.5).

**Exports and types**

- Where the symbol is used in its own file, `export` was dropped: 156 declarations.
- Where it is used nowhere, it was deleted:
  - `ensureSystemPlayer` (deprecated);
  - `testCityWithStock`, `isSystemUtilityBuildingCode`, `isCoreProductionBuildingCode`;
  - `SIZE_PER_CELL`, `INITIAL_VIEWPORT_HALF_EXTENT`, `READY_HEALTH_PATH`;
  - the `Database` alias;
  - on the web, `RELATION_GLYPH_NAMES`, `useMarkReportAsRead` and `resetSystemPlayerObservabilityWsListenerForTests`.
- The re-exports of the `Pending*` port types and the `*_SINGLETON_KEY` constants were removed from `adapter/job-queue/index.ts` and from the adapters.

**Configuration (`knip.jsonc`)**

- The file was renamed from `knip.json` so that each exception carries its reason as a comment.
- **Server entries:**
  - the migrations, which the Kysely migrator loads from their folder;
  - `scripts/*`, which run with `tsx` or `node`.
- **Web:** `scripts/*.cjs` is an entry. `src/index.tsx` comes from `index.html` through the Vite plugin, and the routes stay entries.
- **`ignoreDependencies`:** `@fontsource/oxanium` and `tailwindcss`, both imported from `src/index.css`, which knip does not read.
- **Removed:**
  - the redundant `ignore` patterns (`*.spec.ts`, `*.test.ts`, `routeTree.gen.ts`);
  - the bogus `"main": "index.js"` of `apps/server/package.json`.

### Tests and checks

**New tests**

- `adapter/job-queue/retention.spec.ts`:
  - the listed queues get `deleteAfterSeconds: 3600` after their `createQueue`, and the others are untouched;
  - the old-job alignment;
  - a second boot makes the same calls;
  - a failed alignment still boots;
  - the maintenance interval.
- `adapter/logger.spec.ts`:
  - `LOG_LEVEL` is parsed, with default `info`;
  - the stdout level follows it, and the tick file stays at `debug`;
  - errors are still written.
- `app/command/gather-pulse-logs.spec.ts`:
  - a city pulse and an outpost pulse that gather write no `info` line;
  - other commands keep their `info` « run » line.
- `app/event-bus.spec.ts`: pulse events go to `debug`, others to `info`.
- `adapter/database/hot-indexes.spec.ts`: the migration's SQL, up and down.

**Results**

- `yarn client:build && yarn build` passes.
- Server tests: 342 files, 2,371 passed, 2 skipped.
- Web tests: 173 files, 1,074 passed.
- Server `tsc`: 40 errors, the same list as before.
- Web `tsc`: 43 errors, the previous list minus `reportWebVitals.ts`.
- `yarn knip`: nothing reported.

## Implementation notes — push 2

Push 2 covers §4: the gather pulse and the `AppService` split. No migration. Pushes 3–4 (web code splitting, type checking and lint in CI) are not started.

### Parity (§4.3)

`app/command/gather-parity.spec.ts` was written and recorded **on the old code** before any production code changed, then kept unchanged.

**The fixture world** (`app/test-support/production-world.ts`) is an in-memory repository behind the real engine relic, guild and occupation ports, with a real `WorldEventService` loaded with the storms. It holds:
- five players of five factions, with varied technologies;
- one player in « Marchands » with boost steps, and one in « Armée »;
- a city under a storm that ends between two pulses;
- a city holding two relics (a production effect), on an improved cell;
- a city in energy deficit (ratio ≈ 0.659);
- a city over its plastic warehouse and under its mushroom warehouse;
- three cities occupied with the light, normal and heavy policies. One of them holds a suspended relic. One starts with a tribute already taken. One starts half a unit under the cap, so it fires the « tribute full » alert;
- a permanent outpost under a drifting storm (in the storm for two pulses, out of it for the third);
- an occupied outpost, a temporary camp and a full outpost.

**What is stored**, as inline snapshots:
- the HTTP reads of every city and outpost before the first pulse and after the last: earnings, pre-cell earnings, multipliers, relic lines, world event, energy and warehouses;
- after each of three pulses (+60 s, +120 s, +1 h): every stock, every tribute and every event, including the occupation alerts.

A last test checks that the first pulse adds `floor(60 × HTTP rate)` to each free city below its cap, so the pulse and the reads agree.

**Result:** the snapshots recorded on the old code pass unchanged on the new code (`CI=true`, so no snapshot can be rewritten).
- Rates match bitwise. The order of the floating-point operations was kept: faction × relic, then × storm; earnings × energy ratio, then rounding to the cent; the energy terms summed in the same order; the relic copies read in `acquired_at` order.
- Stocks are compared as the `integer` column keeps them. The test repository rounds each written stock with `Math.round`, as Postgres does with a float.

### What was built

**Pure computation (`core/production/`)**
- `multipliers.ts`: technology and faction production multipliers, the Marchands water boost, the storm line and rounding to the cent.
- `city.ts`: city earnings per second, the production breakdown, the energy breakdown and consumption, and warehouses. The input is `CityProductionInput`: building and technology levels, the owner's « Stockage compressé », faction, guild water boost, relic effects, cell coefficients and the storm multiplier.
- `outpost.ts`: outpost earnings, the breakdown and warehouses. The input is `OutpostProductionInput`.
- These modules have no `Factory` and no I/O. They are tested in `city.spec.ts` and `outpost.spec.ts`, which port the old `AppService` production tests.

**Bulk loader (`app/service/production.ts`)**
- `loadCityProductionInputs` and `loadOutpostProductionInputs` build the inputs of a set of settlements, with one query per kind of data:
  - buildings;
  - technologies;
  - players;
  - guild memberships;
  - relic copies, live effects and knowledge (cities only; knowledge only when a copy or live effect exists);
  - cells and their improvements;
  - troops (outposts only).
- The storm is read from the in-memory cache at the pulse instant.
- `ProductionService` holds the single-settlement reads. They use the same loader with one id: `getCityProduction` (breakdown, energy, consumption and warehouses from one load), `getCityEarningsBySecond`, `getCityEnergyConsumptionBreakdown`, `getCityWarehousesCapacity`, `getOutpostProductionBreakdown`, `getOutpostEarningsBySecond`, `getOutpostWarehousesCapacity`, `getProductionTechnologyMultipliers` and `getProductionFactionMultipliers`.

**New repository and port methods**
- Repository:
  - `building.listByCityIds`, `technology.listByPlayerIds`, `cell.listByIds` and `troop.listByCellIds`;
  - `resource_stock.listByCellIds` and `resource_stock.updateMany`, which runs one `UPDATE … FROM (VALUES …)` per 5,000 stocks;
  - `guild.listMemberships`;
  - `relic.listByPlayerIds`, `relic.listLiveEffectsByPlayerIds` and `relic.listKnowledgeByPlayerIds`;
  - `occupation.listOpenByOwners`, `occupation.listOpenAt` and `occupation.saveTributes`, which runs one `UPDATE … FROM (VALUES …)` on the tribute columns.
- Ports:
  - `RelicPort.activeEffectsOf`, which calls `loadActiveRelicEffectsOf` in `app/query/relic/effects.ts`;
  - `GuildPort.bonusesOf`;
  - `OccupationPort.occupiedCityIdsOf` and `OccupationPort.openAtPlaces`;
  - `OccupationPort.collectTributes`, which replaces `collectTribute`.

**Pulse**
- `progressGatherAllCities` and `progressGatherAllPermanentOutposts` work in this order:
  1. list the settlements;
  2. load the inputs;
  3. read the stocks last, to keep the window between reading and writing them short;
  4. hand everything to `gatherSettlements` (`app/command/gather/pulse.ts`).
- `gatherSettlements` gathers each stock, reads the open occupations of the gathered places in one query, and takes tribute through `collectTributes` only when one is open. It then writes every changed stock with one `updateMany`.
- The events, the push 1 debug lines and `runCommand(…, { pulse: true })` are unchanged.

**`AppService` split**
- `app/service.ts` went from 1,241 to 361 lines. Production, energy and warehouses moved to `ProductionService` and `core/production/`.
- Requirement levels moved to `RequirementLevelsService` in `app/service/requirement.ts`. Its tests are in `requirement.spec.ts`.
- These were deleted: `NEUTRAL_CELL_COEFFICIENTS`, `assertOutpostResourceStockContext` and the private loaders.
- Every caller was updated: about 40 commands, queries, test worlds and specs.

### Queries per pulse

**After.** Counted by `app/command/gather/pulse-queries.spec.ts`. The test runs the real Postgres repositories and the engine ports against a scripted Kysely driver, and counts every compiled query through Kysely's `log`. The count is the same for 1, 10 and 50 settlements, with one occupied city and one awake relic.

| Pulse | 1 | 10 | 50 |
| --- | --- | --- | --- |
| Cities, before | 48 | 471 | 2,351 |
| Cities, after | 14 | 15 | 15 |
| Outposts, before | 15 | 141 | 701 |
| Outposts, after | 10 | 10 | 10 |

- **The 15 city queries:**
  - city;
  - building;
  - technology;
  - player and guild membership;
  - open occupations of the owners (for relics);
  - relic copies and live effects;
  - relic knowledge (only when a copy or effect exists, hence 14 for one city without a relic);
  - cell and cell improvements;
  - stocks;
  - open occupations at the gathered places;
  - one stock update;
  - one tribute update (only when tribute is taken).
- **Before:** counted on the old code in the same test world through its repository-call counter, without relics or guilds. Each `cell.getById` also reads the improvements. With relics and guilds the old path made more.
- The test also checks the SQL shape: one `update resource_stock … from (values (…))` with one row per changed stock.
- The same statement was run once on a temporary table in the local Postgres, with text parameters as node-pg sends them: two rows updated, timestamps kept.

### Deviations

- **Pulse instant.** Storm, relic and guild effects are read at the pulse instant for every settlement, not at a `Date.now()` taken per call a few milliseconds apart.
- **Missing building or technology row.** It counts as level 0 in the bulk loader. Before, `getLevel` or `technology.get` threw and failed the whole pulse.
- **Missing stock, owner or cell.** The settlement is skipped with a `warn` line and the others are gathered. Before, the whole pulse failed.
- **Whole units.** Stocks are rounded to whole units after tribute (`Math.round`), and the amounts are sent as `double precision`.
  - Before, a stock left fractional by a tribute was sent as a fractional text parameter to the `integer` column. Postgres rejects that (`invalid input syntax for type integer`), and the error aborted the whole pulse transaction.
  - So, since slice 070, any occupied place that produced in a pulse probably blocked that pulse for every city or outpost. The production logs should show it.
- **Tribute write.** Only the four tribute columns are written (`saveTributes`), not the whole occupation row.
- **Removed commands.** The per-settlement `city:gather` and `outpost:gather` commands are gone, and with them their debug « run » lines. The pulse logs « gathering resources for all … » and « resources gathered » at `debug`.
- **City read API.** `getCityProductionBreakdown` and `getCityEnergyBreakdown` are replaced by `ProductionService.getCityProduction`, which returns both from one load. `getOutpostWarehousesCapacity` still reads one technology level.
- **Older specs.** Specs 015, 027, 050, 052 and 053 still name the old `AppService` production methods. The table below gives the new names; 006 and 070 were updated.

### Files moved

| Before | After |
| --- | --- |
| `AppService.getCityEarningsBySecond`, `getCityProductionBreakdown`, `getCityEnergyBreakdown`, `getCityEnergyConsumptionBreakdown`, `getCityWarehousesCapacity` | `core/production/city.ts` (pure), `ProductionService` in `app/service/production.ts` |
| `AppService.getOutpostEarningsBySecond`, `getOutpostProductionBreakdown`, `getOutpostWarehousesCapacity` | `core/production/outpost.ts`, `ProductionService` |
| `AppService.getProductionTechnologyMultipliers`, `getProductionFactionMultipliers` | `core/production/multipliers.ts`, `ProductionService` |
| `AppService.get{Building,Technology,Troop,Defense}RequirementLevels` | `RequirementLevelsService` in `app/service/requirement.ts` |
| `app/command/city/gather.ts`, `app/command/outpost/gather.ts` and their specs | `app/command/gather/pulse.ts`, `pulse.spec.ts`, `pulse-queries.spec.ts` and `gather-parity.spec.ts` |
| `collectTribute` | `collectTributes` in `app/command/occupation/tribute.ts` |

### Tests and checks

**New tests**
- `gather-parity.spec.ts` (§4.3).
- `gather/pulse.spec.ts`:
  - no write and no event when no time has passed;
  - one bulk write for many cities;
  - an idle city left alone;
  - the warehouse cap;
  - tribute only from the occupied city, with whole stocks;
  - a city with no stock skipped with a warning;
  - permanent outposts only.
- `gather/pulse-queries.spec.ts`: the query count above.
- `core/production/{city,outpost}.spec.ts`.
- `app/service/requirement.spec.ts`.
- `gather-pulse-logs.spec.ts`, `terraform/effective.spec.ts` and `query/city/get.spec.ts` now run on the bulk methods.

**Results**
- `yarn client:build && yarn build` passes.
- Server tests: 346 files, 2,375 passed, 2 skipped.
- Web tests: 173 files, 1,074 passed.
- Server `tsc`: 40 errors, the same files as before; none is in a file this push touched.
- Web `tsc`: 43 errors, the same list.
- `yarn knip`: nothing reported.

### Measured in production after push 2 (2026-12-05)

These are the §4.4 samples: 60 seconds each, the same players (4 cities, 16 outposts), commit `aa18faa2`.

| Table | Before (per min) | After (per min) |
| --- | --- | --- |
| `building` | 873 | 62 |
| `technology` | 443 | 50 |
| `player` | 452 | 142 |
| `cell` | 655 | 387 |
| `cell_improvement` | 490 | 221 |
| `resource_stock` | 393 | 404 |
| transactions | ~1,500 | ~1,680 |
| `pgboss.job_common` | 1,482 | 1,667 |

- **Gather reads.** The `building`, `technology` and `player` reads fall by 70–93 %.
- **Probe counts.** `pg_stat_user_tables` counts index probes, not queries. A bulk `UPDATE … FROM (VALUES …)` or `= ANY(…)` lookup over 20 settlements counts about 20 probes. So `resource_stock` and `cell` stay high while running 2 statements per pulse instead of about 40.
- **Transactions.** The §4.4 target was wrong. Transactions per minute did not fall, because about 1,600 of them are pg-boss polling `job_common` for about 35 queues every 2 s, not the gather. Raising the polling interval of rare queues is the follow-up already listed, and the next lever on database load.
- **Health.** Stocks kept rising at their usual rates across the deploy. There were no errors or warnings in the logs.
