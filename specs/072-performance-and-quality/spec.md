# Slice 072 — Performance et qualité

**Status**: Planned.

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

## Decisions (proposed, to confirm on review)

| Topic | Decision |
| --- | --- |
| Scope | Performance and tooling only. No gameplay, balance, text or API shape change. |
| Delivery | Five pushes, in the order of §8, so a regression points at one part. |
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

## Numbers to confirm on review

1. 1 h retention for high-frequency queues; 7 days for the rest.
2. Under 3,000 log lines per hour at `info`.
3. Landing page ≤ 200 kB gzip of JavaScript.
4. Gather: about 15 queries per pulse at most, recomputed every pulse, no rate cache.
5. CI fails on any type error, lint error or knip finding.
