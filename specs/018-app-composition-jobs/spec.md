# Slice 018 — Application composition and background jobs

**Status**: As implemented on `main` (brownfield).

**Index**: App composition & jobs

## Summary

The server process is composed in `apps/server/src/index.ts`: load env, connect Postgres, migrate, start pg-boss **job queue**, register workers, schedule recurring jobs, generate world (once), ensure system player, launch HTTP+WebSocket. **Factory** is the composition root for repository, logger, lock, event bus, and job queue.

## Startup sequence (`index.ts`)

1. `Factory.getRepository().connect()`
2. `migrateToLatest()` — `adapter/database/migrate`
3. `jobQueue.start()` — creates queues (see below)
4. `registerJobWorkers(jobQueue)` — `adapter/job-queue/register-workers.ts`
5. Schedule: city gather, outpost gather, report cleanup, chat cleanup, ranking compute (immediate `execute_at: now()`; each `ensure*Scheduled` keeps an already pending job)
6. `generateWorld()` — ignore `world:already-exists`
7. `ensureSystemPlayer()` — log errors
8. `ensureSystemPlayerTickScheduled({ tick_index: 0 })`
9. `launchServer({ logger, eventBus: Factory.getEventBus() })`
10. SIGTERM/SIGINT → `jobQueue.stop()` and exit

`gameTimeScale !== 1` logs a warning (`shared/game-time-scale`).

## Factory (`adapter/factory.ts`)

| Getter | Implementation |
| --- | --- |
| `getRepository()` | `PostgresRepository` singleton |
| `getJobQueue()` | `createJobQueue` (pg-boss adapter) |
| `getEventBus()` | `AppEventBus` |
| `getLock()` | `LockInMemory` |
| `getLogger` / `getTickLogger` | stdout loggers |
| `runInTransaction` | `withTransaction` |

## Job queues (pg-boss names)

| Queue | Policy | Worker command |
| --- | --- | --- |
| `building.upgrade.finish` | default | `finishBuildingUpgrade` |
| `technology.research.finish` | default | `finishTechnologyResearch` |
| `troop.recruit.progress` | stately | `progressTroopRecruitment` |
| `troop.movement.finish` | default | `sagaFinishOneMovement` |
| `city.resources.gather` | stately | `progressGatherAllCities` |
| `outpost.resources.gather` | stately | `progressGatherAllPermanentOutposts` |
| `communication.report.cleanup-old-read` | stately | `cleanupOldReadReports` |
| `communication.chat.cleanup` | stately | `cleanupCommunicationChat` ([`032`](../032-messaging/spec.md)) |
| `ranking.compute` | stately | `computeRankings` ([`034`](../034-rankings/spec.md)): self-rescheduling every 60 minutes (`RANKING_COMPUTE_INTERVAL_MS`), `singletonKey` `global` |
| `system.player.tick` | stately | `tickSystemPlayers` |

Port interface: `apps/server/src/app/port/job-queue.ts`; adapter: `adapter/job-queue/job-queue.ts`.

## HTTP stack (`web/http.ts`)

Express + CORS + JSON body → `router()` → error middleware → `createServer` + `setupWebSocketServer`. Port from `HTTP_PORT` (default `3000`).

## Out of scope

`containers/` deployment manifests, CI workflows, marketing site.

## Objectives ([`052`](../052-quests-and-achievements/spec.md))

- `Factory.afterCommit(fn)` (`withTransaction` in `adapter/database/context.ts`): callbacks run in order after the outermost commit, are dropped on rollback, run at once outside a transaction; errors are logged.
- New ports bound in `Factory`: `getObjectiveRecorder()` (`TransactionalObjectiveRecorder`; specs default to a no-op recorder in `test-support/vitest-setup.ts`), `getStoryStatePort()` (empty until 049 / 050), `getStoryGrantPort()` (logged no-op until 049); `getPlayerAchievementPort()` now reads 052's `listPublicAchievements`.
- Boot: `assertStoryQuestsValid(STORY_QUESTS)` before connecting, `ensureObjectiveBackfill` right after the migrations and before the job queue starts (waits for 054's battle record backfill), `registerObjectiveListeners` before the HTTP server.
- Queue `objective.recompute` (stately): the admin « Recalculer » for every human player.
- `#content/*` import alias (`apps/server/src/content/`) for authored data files.

## World events ([`053`](../053-world-events/spec.md))

Three queues: `world-event.tick` (stately, singleton `global`, self-rescheduling every 5 min real time, `ensureWorldEventTickScheduled` at boot after `ensureSystemPlayers`), `world-event.transition` (one job per future transition, singleton `<id>:<to>:<time>`), `world-event.horde.wave` (stately, `<id>:<wave>`). Boot validates `STORY_EVENTS` (`world-event:invalid-story-events`), reloads the environment modifier cache, and `WORLD_EVENT_SCHEDULER_ENABLED=false` forces the scheduler pause.

## Evidence index

| Area | Paths |
| --- | --- |
| Entry | `apps/server/src/index.ts`, `apps/server/src/load-env.ts` |
| Factory | `apps/server/src/adapter/factory.ts` |
| Jobs | `apps/server/src/adapter/job-queue/`, `apps/server/src/app/port/job-queue.ts` |
| Migrations | `apps/server/src/adapter/database/migrate.ts` |
| Web boot | `apps/server/src/web/http.ts` |

## Territory (slice 065)

New queue `territory.passage` (one job per hostile movement and territory owner, at the entry time). Boot step `ensureTerritoryBuilt` after the migrations: rebuilds `territory_cell` once (`data_backfill` key `territory`) and raises `territory_peak`. See [`065`](../065-territory/spec.md).

## Halte, redirection et interception (slice 068)

Queues `field.encounter` (one job per movement and post at the entry time, cancelled or rescheduled on a halt, a redirection or a delay) and `field-post.expire`; boot data step `ensureFieldPosts` (`data_backfill` key `field_posts`) turns existing human field stacks into halt posts. See [`068`](../068-halt-and-interception/spec.md).
