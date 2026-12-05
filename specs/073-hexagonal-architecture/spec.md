# Slice 073 — Architecture hexagonale

**Status**: Planned.

## Summary

The server is laid out in four layers: `core/` (domain), `app/` (commands, queries, ports, services), `adapter/` (infrastructure behind the ports) and `web/` (HTTP and WebSocket). An audit of every import outside the specs (2026-12-05, commit `c6d48992`) shows the domain is clean, but four boundaries leak:

- **`core/` is pure.** It has no I/O, no `Factory` and no infrastructure package. The only impurities are 3 `Date.now()` used as parameter defaults and 2 `Math.random()` in `core/world/service.ts`.
- **`app/` uses no infrastructure package** (no Kysely, pg, pg-boss, Express or ws). It reaches infrastructure through 24 port interfaces in `app/port/`, which 29 adapter classes implement.

The leaks, by size:

1. **`app/` depends on `adapter/` through the locator.** `Factory` lives in `adapter/factory.ts` and `app/` imports it 294 times (198 spec and test-support files import it too). It hands out port interfaces, but the dependency points the wrong way: `app/` cannot be built without `adapter/`. One command also imports an adapter directly (`app/command/bug-report/create.ts` → `#adapter/build-id`).
2. **Game logic sits in `adapter/`.** 15 adapter files are not infrastructure: they implement feature ports (fog, guild, occupation, territory, resource routes, terraform, field, relics, exploration, achievements, world events) by calling `app/` commands, queries and services. They need 14 `await import()` to dodge the import cycles this creates (`app` → `Factory` → engine → `app`).
3. **Seven HTTP handlers skip `app/`.** Six read a repository or a port straight from `Factory`. The admin combat simulator handler (320 lines) computes combat modifiers itself.
4. **`app/` and `core/` depend on the HTTP contract.** 32 `app/` files import response types from `@eoneom/api-client/src/endpoints/…` (19 endpoint modules). `bug-report/create.ts` throws the HTTP `RequestError.RATE_LIMITED`. `core/system-player/observability/troop-label.ts` imports `TroopCode` from the API client, which itself re-exports it from `core`.

Smaller edges: `adapter/build-id.ts` imports `#web/config`.

What changes:

1. Handlers read through `app/` queries.
2. Read models become `core` view types that the API client re-exports, as `core/occupation/view.ts` already does.
3. The feature ports move from `adapter/` to `app/service/`, and their test doubles to `app/test-support/`.
4. `Factory` moves to `app/`; a composition root at `src/wiring.ts` registers the infrastructure adapters at boot.
5. ESLint `no-restricted-imports` rules per layer make every boundary a CI failure.

No game rule, API response or stored row changes.

**Depends on**: [072](../072-performance-and-quality/spec.md) (lint, typecheck and knip block the deploy).

## Decisions (proposed, to confirm on review)

| Topic | Decision |
| --- | --- |
| Dependency direction | `web` → `app` → `core`; `adapter` → `app` (ports) and `core`; `src/index.ts` and `src/wiring.ts` may import everything. `content/` is domain data: `core` and `content` may import each other's types. |
| Locator | Keep the `Factory` name and its static getters, moved to `app/factory.ts`. Infrastructure is registered as lazy providers; app-level services are built by `Factory` itself. |
| Composition root | `src/wiring.ts`, `wireServer()`: called first by `src/index.ts`, the scripts and the vitest setup. |
| Unwired getter | Throws `factory: <name> is not wired` at first use, so a missing registration fails at boot, not mid-game. |
| Feature ports | `app/service/<feature>/engine.ts`. Their in-memory doubles (`Neutral…Port`, `OpenGroundRoutePort`), used only by tests today, go to `app/test-support/neutral/`. |
| Read models | `core/<feature>/view.ts` (admin ones in `core/<feature>/admin-view.ts`): types only, relative imports. The API client endpoint types alias them; the JSON contract is unchanged. |
| Handlers | A handler calls `app/` commands and queries, maps errors and shapes the HTTP answer. It may still import `core` errors, guards and constants. Exceptions: the health probe and the rate-limit middleware, which check infrastructure. |
| Enforcement | ESLint `no-restricted-imports` and `no-restricted-syntax` in the existing flat config. No new dependency. Specs and `test-support/` may import adapters (integration tests). |
| Rollout | Three pushes, each deployable with no behaviour change. The lint rules for a boundary land in the push that clears it. |

## Vocabulary (to add to `CLAUDE.md`, Server section, on implementation)

These are code terms, not game terms, so they go in `CLAUDE.md`, not `CONTEXT.md`.

| Term | Meaning | Avoid |
| --- | --- | --- |
| Port | An interface in `app/port/` that `app/` calls and something else implements. | gateway |
| Infrastructure adapter | A class in `adapter/` that implements a port with a database, the job queue, the clock, crypto, the logger or the filesystem. | engine |
| Feature port | A port one feature offers another (fog, guild, occupation…), implemented in `app/service/<feature>/engine.ts` with `app/` commands and queries. | engine adapter |
| Neutral port | The in-memory double of a feature port, in `app/test-support/neutral/`, that specs bind by default. | stub |
| Composition root | `src/wiring.ts`: the one place that picks the adapters and registers them in `Factory`. | bootstrap |
| Read model | A `core/<feature>/view.ts` type that a query returns and the API client re-exports. | DTO |

## 1. Target dependencies

| From \ To | core | content | app | adapter | web | api-client | infra packages¹ |
| --- | --- | --- | --- | --- | --- | --- | --- |
| core | — | types | ✗ | ✗ | ✗ | ✗ | ✗ |
| content | ✓ | — | ✗ | ✗ | ✗ | ✗ | ✗ |
| app | ✓ | ✓ | — | ✗ | ✗ | ✗ | ✗ |
| adapter | ✓ | ✓ | ports, events and `Factory`²| — | ✗ | ✗ | ✓ |
| web | ✓ | ✓ | ✓ | ✗ | — | ✓ | ✓ |
| `index.ts`, `wiring.ts` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |

¹ `express`, `ws`, `kysely`, `pg`, `pg-boss`, `pino`, and Node's `fs`, `net`, `http`, `child_process`. `node:crypto` and `node:events` stay allowed in `app/` (the event bus, the knowledge key hash); `assert` stays allowed everywhere.
² Plus `adapter/job-queue/register-workers.ts`, a driving adapter that runs `app/` commands from jobs.

## 2. Handlers through `app/` (push 1)

| Handler | Today | Change |
| --- | --- | --- |
| `web/handler/alliance/get.ts` | `Factory.getRepository().resource_route.listRefusals` | The alliance query returns the route refusals (`app/query/alliance/get.ts`). |
| `web/handler/guild/exclusive-info.ts` | `Factory.getGuildPort().membershipOf` | New `app/query/guild/exclusive-info.ts`. |
| `web/handler/city/get.ts` | `Factory.getOccupationPort().placeView`, `Factory.getRelicContent().by_code` | The city query returns the occupation view and the relic names it needs. |
| `web/handler/outpost/get.ts` | `Factory.getOccupationPort().placeView` | The outpost query returns the occupation view. |
| `web/handler/occupation/index.ts` | `Factory.getOccupationPort().viewsFor` | New `app/query/occupation/list.ts`, next to the existing views. |
| `web/handler/world/markers.ts` | `Factory.getWorldEventService()` | New `app/query/world/markers.ts`. |
| `web/handler/admin/combat-simulator/post.ts` | Builds technology modifiers, fortification and the terrain multiplier, then calls `simulate` | New `app/query/admin/combat-simulator.ts` takes the parsed request and returns the result. The handler keeps parsing (`parse-defenses.ts`) and the HTTP mapping. |

The answers stay byte for byte the same; the existing handler specs prove it.

## 3. Read models out of the API client (push 1)

Each type `app/` imports from `@eoneom/api-client/src/endpoints/<module>` moves to `core/<feature>/view.ts` (admin: `core/<feature>/admin-view.ts`), with the same name and shape. The endpoint module then imports it through `@server-core/…` and re-exports it, as `endpoints/city/get.ts` does with `OccupationView`.

| Endpoint module (today) | `app/` readers | Target |
| --- | --- | --- |
| `objective/shared`, `objective/overview`, `objective/achievement` | `command/objective/{claim,reroll,skip}`, `query/objective/{view,overview,own-achievements}` | `core/objective/view.ts` |
| `admin/objective` | `query/objective/admin` | `core/objective/admin-view.ts` |
| `onboarding/shared` | `command/onboarding/tutorial`, `query/onboarding/overview` | `core/onboarding/view.ts` |
| `guild/shared` | `query/guild/{board,overview,view}` | `core/guild/view.ts` |
| `admin/guilds` | `query/guild/admin` | `core/guild/admin-view.ts` |
| `relic/shared` | `query/relic/{overview,view}` | `core/relic/view.ts` |
| `admin/relics` | `query/relic/admin` | `core/relic/admin-view.ts` |
| `world-event/shared` | `query/world-event/{overview,view}` | `core/world-event/view.ts` |
| `admin/world-events` | `query/world-event/admin` | `core/world-event/admin-view.ts` |
| `world/sites` | `query/world/{sites,get-cells}`, `query/troop/post/list` | `core/site/view.ts` |
| `world/wreckage` | `query/world/wreckage` | `core/wreckage/view.ts` |
| `expedition/shared` | `query/expedition/view` | `core/expedition/view.ts` |
| `admin/sites` | `query/expedition/admin` | `core/expedition/admin-view.ts` |
| `journal/shared` | `query/journal/overview` | `core/journal/view.ts` |
| `route/shared` | `query/route/list` | `core/route/view.ts` |
| `terraform/shared` | `query/terraform/{city,outpost}` | `core/terraform/view.ts` |
| `admin/bug-reports` | `query/bug-report/admin` | `core/bug-report/admin-view.ts` |
| `admin/system-player-stats` | `query/admin/system-player-stats`, `command/player/system/emit-stats` | `core/system-player/observability/view.ts` |
| `admin/combat-simulator` | the handler (section 2) | `core/combat/simulator-view.ts` |

- **Imports.** The web reaches these files through the API client, so they import their neighbours with relative paths (`CLAUDE.md` rule).
- **Response wrappers.** Types named `…DataResponse` that are a whole response body keep their API client name as an alias of the core view (`export type GuildBoardDataResponse = GuildBoardView`), so the web does not change.

## 4. Feature ports into `app/` (push 2)

| Today (`adapter/`) | Lines | Target |
| --- | --- | --- |
| `fog/engine.ts` | 421 | `app/service/fog/engine.ts` |
| `guild/engine.ts` | 266 | `app/service/guild/engine.ts` |
| `occupation/engine.ts` (7 lazy imports) | 136 | `app/service/occupation/engine.ts` |
| `territory/engine.ts` (1 lazy) | 109 | `app/service/territory/engine.ts` |
| `world/route.ts` (`TerrainRoutePort`) | 90 | `app/service/route/terrain.ts` |
| `relic/port.ts`, `relic/world.ts` | 68, 24 | `app/service/relic/engine.ts`, `app/service/relic/world.ts` |
| `resource-route/engine.ts` | 47 | `app/service/resource-route/engine.ts` |
| `world-event.ts` (3 lazy) | 26 | `app/service/world-event/create.ts` |
| `exploration/story-grant.ts`, `story-state.ts`, `relic-excavation.ts` | 26, 52, 19 | `app/service/exploration/` |
| `field/engine.ts` (2 lazy) | 19 | `app/service/field/engine.ts` |
| `terraform/engine.ts` | 17 | `app/service/terraform/engine.ts` |
| `player-achievement.ts` | 10 | `app/service/objective/player-achievement.ts` |
| `*/neutral.ts` (9 files), `world/open-route.ts` | | `app/test-support/neutral/` |

- **Lazy imports.** Each `await import()` that guarded a cycle through `Factory` becomes a static import once the cycle is gone. One that still guards a real cycle stays, with a comment naming the cycle.
- **What stays in `adapter/`.** The database, the job queue and its workers, the logger, the lock, the rate limiter, the crypto random source, the build id reader, the admin names from the environment, the transactional objective recorder, the battle record reader and `world/preview.ts` (tooling).

## 5. `Factory` in `app/` and the composition root (push 3)

- **Move.** `adapter/factory.ts` becomes `app/factory.ts`, with the same getters and setters. Every `#adapter/factory` import becomes `#app/factory` (294 in `app/`, 198 in specs and test-support, plus `web/`, `adapter/` and the scripts).
- **Providers.** Infrastructure getters return what `wireServer()` registered, created lazily on first use as today. App-level getters (feature ports, the world event service, the event bus) build their `app/` implementation.

`src/wiring.ts` registers:

| Getter | Provider |
| --- | --- |
| `getRepository` | `PostgresRepository` |
| `getJobQueue` | `createJobQueue` |
| `getLogger`, `getTickLogger` | `createStdoutLogger`, `createTickLogger` |
| `getLock` | `LockInMemory` |
| `getRateLimiter` | `RateLimiterInMemory` |
| `getRandomSource` | `CryptoRandomSource` |
| `getObjectiveRecorder` | `TransactionalObjectiveRecorder` |
| `getBattleRecordPort` | `RepositoryBattleRecordPort` |
| `getBuildId` (new) | the build id reader, given `webDistDir()` |
| `getAdminPlayerNames` | `getAdminPlayerNamesFromEnv` |

- **Callers.** `src/index.ts`, `scripts/set-password.ts`, `scripts/ai-simulate.ts` and `src/test-support/vitest-setup.ts` call `wireServer()` before anything else. The vitest setup then binds the neutral ports, as today.

## 6. Smaller edges (push 1)

| Edge | Change |
| --- | --- |
| `app/command/bug-report/create.ts` → `RequestError.RATE_LIMITED` | New `BugReportError.RATE_LIMITED = 'request:rate-limited'` in `core/bug-report/error.ts` (the value the client already handles), mapped to 429 in `web/middleware/error.ts`. |
| `app/command/bug-report/create.ts` → `#adapter/build-id` | Reads `Factory.getBuildId()`. In push 1 the getter wraps the current reader; push 3 moves it to the composition root. |
| `adapter/build-id.ts` → `#web/config` | The reader takes the web dist folder as a parameter; the caller passes `webDistDir()`. |
| `core/system-player/observability/troop-label.ts` → `@eoneom/api-client` | Imports `TroopCode` from `../../troop/constant/code`. |

## 7. Enforcement

Rules added to `eslint.config.js`, each in the push that clears its boundary. Specs (`*.spec.ts`) and `test-support/` are exempt from the `app` → `adapter` rule only.

| Files | Forbidden | Push |
| --- | --- | --- |
| `apps/server/src/core/**` | `#app/*`, `#command/*`, `#adapter/*`, `#web/*`, `@eoneom/api-client*`, the infrastructure packages, and relative paths into `app/`, `adapter/` or `web/` | 1 |
| `apps/server/src/content/**` | the same as `core` | 1 |
| `apps/server/src/web/**` | `#adapter/*`; calls to `Factory.getRepository()`, `Factory.get…Port()`, `getWorldEventService()`, `getRelicContent()` and `getExplorationContent()`. The health probe and the rate-limit middleware are exempt. | 1 |
| `apps/server/src/adapter/**` | `#web/*`; `#app/command/*`, `#app/query/*`, `#app/saga/*`, `#app/service/*`, except `job-queue/register-workers.ts` | 2 |
| `apps/server/src/app/**` | `#adapter/*`, `#web/*`, `@eoneom/api-client*`, the infrastructure packages | 3 |

Each rule's message names this spec and the layer's allowed targets.

## HTTP and API client

- No route, request or response changes.
- The API client keeps every exported name. The types listed in section 3 become re-exports from `@server-core/…`.
- The web bundle does not change, since these are types only. The landing budget stays checked by the web build.

## Persistence and migration

None. No migration, no data step. Jobs in flight, movements and events are untouched.

## Testing

| Area | Cases |
| --- | --- |
| Behaviour | The whole server and web suites pass with only import paths changed. Specs of moved files move with them. Coverage thresholds (slice 072 follow-up) still hold. |
| New queries | `alliance/get` with refusals, `guild/exclusive-info`, `occupation/list`, `world/markers`, `admin/combat-simulator`. Each returns what the handler built before, for the same fixtures. |
| Wiring | `src/wiring.spec.ts`: after `wireServer()`, every `Factory` getter resolves; a getter with no provider throws `factory: <name> is not wired`. |
| Module graph | `src/module-graph.spec.ts` imports every non-spec module of `core/`, `content/`, `app/` and `adapter/` eagerly (`import.meta.glob`). It fails on a circular-initialisation error that a removed lazy import could expose. |
| Bug report | Over the limit, the client still gets HTTP 429 with the same `error_code`. |
| Lint rules | Once per rule, by hand: one forbidden import in each layer makes `yarn lint` fail, then revert, as in slice 072 push 4. |
| Checks | `yarn client:build && yarn build`, `CI=true yarn server:test`, `yarn web:test`, `yarn typecheck`, `yarn lint`, `yarn knip`. |

## Deploy risks

- **Boot order.** Moving code and removing lazy imports can change module initialisation order. The module graph test and the wiring test cover it in CI; the deploy's health check covers the boot itself.
- **Missing provider.** A getter used before `wireServer()`, or one left out, throws at first use. All boot paths call `wireServer()` first.
- **Players.** Nothing visible changes. The server restarts once per push, as for any deploy.

## Out of scope

- Replacing the static locator with constructor injection.
- Splitting `AppService` further.
- Type-checking the server specs (slice 072 follow-up).
- Making `core` clock-free (the 3 `Date.now()` defaults) and randomness-free (the 2 `Math.random()` in `core/world/service.ts`).
- The web app's own structure.

## Updates to other specs

| Spec | Change |
| --- | --- |
| [072](../072-performance-and-quality/spec.md) | Follow-ups: point to 073 for the layer lint rules. |

Also on implementation: the `CLAUDE.md` Server section (the layout with `src/wiring.ts`, `app/factory.ts`, `app/service/<feature>/`, the vocabulary above) and the « Implementing a spec » notes.

## Files (expected)

- **New:**
  - `src/wiring.ts`, `src/wiring.spec.ts`, `src/module-graph.spec.ts`, `app/factory.ts`;
  - `app/service/{fog,guild,occupation,territory,route,relic,resource-route,world-event,exploration,field,terraform,objective}/…`, `app/test-support/neutral/…`;
  - `app/query/{guild/exclusive-info,occupation/list,world/markers,admin/combat-simulator}.ts` with specs;
  - the `core/**/view.ts` and `core/**/admin-view.ts` files of section 3, `core/bug-report/error.ts` (`RATE_LIMITED`).
- **Moved out:** `adapter/factory.ts`, the 15 files of section 4, the 10 neutral files.
- **Changed:**
  - the 7 handlers of section 2, `web/middleware/error.ts`;
  - the 19 API client endpoint modules of section 3 and `packages/api-client/src/index.ts`;
  - `adapter/build-id.ts`, `src/index.ts`, `scripts/set-password.ts`, `scripts/ai-simulate.ts`, `src/test-support/vitest-setup.ts`;
  - `eslint.config.js`, `knip.jsonc` if needed, `CLAUDE.md`;
  - about 500 files with an import path change (`#adapter/factory` → `#app/factory`, moved ports).

## Numbers to confirm on review

1. Three pushes in the order 1 (handlers, read models, small edges, core/content/web rules), 2 (feature ports, adapter rule), 3 (`Factory`, composition root, app rule).
2. Keep the `Factory` name and static API rather than renaming it to a container.
3. Read models in `core/<feature>/view.ts`, as `core/occupation/view.ts` already is, rather than in `app/query/`.
4. `core` and `content` may import each other's types (10 type imports from `core` to `content` today).
5. Neutral ports move to `app/test-support/neutral/`, since only the specs use them.
6. The health probe and the rate-limit middleware keep reaching infrastructure from `web/`.
