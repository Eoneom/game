# Slice 073 — Architecture hexagonale

**Status**: Implemented on `main` (slice 073).

**Index**: Architecture hexagonale: handlers through app queries, read models in core, feature ports into app, Factory in app with a composition root, layer lint rules in CI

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

## Decisions (locked)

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

## Numbers confirmed on review

1. Three pushes in the order 1 (handlers, read models, small edges, core/content/web rules), 2 (feature ports, adapter rule), 3 (`Factory`, composition root, app rule).
2. Keep the `Factory` name and static API rather than renaming it to a container.
3. Read models in `core/<feature>/view.ts`, as `core/occupation/view.ts` already is, rather than in `app/query/`.
4. `core` and `content` may import each other's types (10 type imports from `core` to `content` today).
5. Neutral ports move to `app/test-support/neutral/`, since only the specs use them.
6. The health probe and the rate-limit middleware keep reaching infrastructure from `web/`.

## Implementation notes — push 1

Push 1 covers §2, §3, §6 and the `core`, `content` and `web` rows of §7. No migration, no data step, no route or response change. Pushes 2 (feature ports, adapter rule) and 3 (`Factory`, composition root, app rule, the `CLAUDE.md` vocabulary and the 072 cross-reference) are not started.

### §2 Handlers through `app/`

After this push, `web/` calls `Factory` only in the health probe and the rate-limit middleware.

| Handler | Now reads | Lines |
| --- | --- | --- |
| `alliance/get.ts` (`GET /alliance/mine`) | `AllianceMineQuery` returns `route_refused_player_ids` | 108 → 100 |
| catalogue handlers (building, technology, troop, defense) | `withGuildInfo`, moved to `app/query/guild/exclusive-info.ts` | — |
| `city/get.ts` | `getCityView` (occupation view, relic names) | 160 → 151 |
| `outpost/get.ts` | `getOutpostView` (occupation view) | 114 → 105 |
| `occupation/index.ts` (`GET /occupation`) | `listOccupationViews`, `app/query/occupation/list.ts` | 172 → 172 |
| `world/markers.ts` | `WorldMarkersQuery`, which now hides the misted markers | 113 → 84 |
| `admin/combat-simulator/post.ts` | `simulateAdminCombat`, `app/query/admin/combat-simulator.ts` | 320 → 250 |

The handler specs pass with their files unchanged: they mock `CityGetQuery.prototype.run`, `OutpostGetQuery.prototype.run`, `WorldMarkersQuery.prototype.run` and `simulateCombat`, which the new reads still call. The JSON key order is kept (the city and outpost answers still spread the occupation block after the mapped fields).

**Deviations**

- **Alliance.** The route refusals are read by `allianceMineHandler` (`GET /alliance/mine`), so they went into `AllianceMineQuery` (`app/query/alliance/mine.ts`), not `app/query/alliance/get.ts`.
- **Guild exclusives.** The whole helper `withGuildInfo` moved (`git mv`) from `web/handler/guild/exclusive-info.ts` to `app/query/guild/exclusive-info.ts`. It is a function the five catalogue handlers call on their entries, not a query class.
- **City and outpost.** `CityGetQuery` and `OutpostGetQuery` are unchanged. The AI calls `CityGetQuery` every tick (`query/player/system/ai-state.ts`, `command/player/ensure-system.ts`), and the occupation read would have cost it one more read per city. New functions in the same modules, `getCityView` and `getOutpostView`, run the query, then add `place_occupation` and, for the city, `relic_production_lines[].name`.
- **World markers.** `app/query/world/markers.ts` already existed (`WorldMarkersQuery`). The mist step (`hideInMist`) moved into it, with its own `now()` call as before.
- **Combat simulator.** `simulateAdminCombat(input)` is a function: it reads nothing. The handler parses each side's levels into numbers (omitted = 0 each) and the militia into a count (omitted = 0). The query builds the Arsenal modifiers, Fortification above level 0, the defender's terrain multiplier and the militia stacks, then maps the result to the wire stacks. Levels at 0 give the same modifiers as an omitted levels object, as before.

### §3 Read models

| Core file | Types (client aliases of whole bodies) |
| --- | --- |
| `core/objective/view.ts` | `ObjectiveView`, `OwnAchievementTier`, `OwnAchievementView`, `ObjectiveOverviewView` (`ObjectiveOverviewDataResponse`), `OwnAchievementListView` (`OwnAchievementListDataResponse`) |
| `core/objective/admin-view.ts` | `AdminObjectiveRow`, `AdminObjectivePlayerData`, `AdminObjectiveStatsData` |
| `core/onboarding/view.ts` | `OnboardingTutorial`, `OnboardingView` (`OnboardingDataResponse`) |
| `core/guild/view.ts` | `GuildExclusiveInfo`, `GuildConvertible`, `GuildExclusiveView`, `GuildServiceView`, `GuildCatalogueEntry`, `GuildPlaceView`, `GuildJobParamsView`, `GuildJobView`, `GuildOverviewView` (`GuildOverviewDataResponse`), `GuildBoardView` (`GuildBoardDataResponse`) |
| `core/guild/admin-view.ts` | `AdminGuildMember`, `AdminGuildWatched`, `AdminGuildsView` (the body of `AdminGuildsResponse`) |
| `core/relic/view.ts` | `RelicPowerKind`, `RelicPowerView`, `RelicCopyState`, `RelicAcquiredVia`, `RelicCopyView`, `RelicCatalogueEntry`, `RelicCityView`, `RelicView` (`RelicDataResponse`) |
| `core/relic/admin-view.ts` | `AdminRelicCopy` |
| `core/world-event/view.ts` | `WorldEventViewStatus`, `WorldEventView`, `WorldEventListView` (`WorldEventListDataResponse`), `HordeDetailView` (`HordeDetailDataResponse`) |
| `core/world-event/admin-view.ts` | `AdminWorldEvent`, `AdminWorldEventsView` (`AdminWorldEventsDataResponse`), `AdminHordePreviewView` (`AdminHordePreviewDataResponse`) |
| `core/site/view.ts` | `WorldSite` |
| `core/wreckage/view.ts` | `WorldWreckageKnowledge`, `WorldWreckageView` (`WorldWreckageDataResponse`) |
| `core/expedition/view.ts` | `ExpeditionEventView` |
| `core/expedition/admin-view.ts` | `AdminSite`, `AdminSitesView` (`AdminSitesDataResponse`) |
| `core/journal/view.ts` | `JournalView` (`JournalDataResponse`), `JournalFragmentView` (`JournalFragmentDataResponse`) |
| `core/route/view.ts` | `RouteEndpointItem`, `RouteHistoryItem`, `RouteItem` |
| `core/terraform/view.ts` | `TerraformCoefficient`, `TerraformTierItem`, `TerraformCityTierItem`, `TerraformCityTrack`, `TerraformCityData`, `TerraformOutpostType`, `TerraformSourceCity`, `TerraformWorkItem`, `TerraformOutpostData` |
| `core/bug-report/admin-view.ts` | `AdminBugReportPlayer`, `AdminBugReportListItem`, `AdminBugReportsView` (the body of `AdminBugReportsResponse`), `AdminBugReportDetail` |
| `core/system-player/observability/view.ts` | the 14 `AdminSystemPlayer…` types, `AdminSystemPlayerStatsSnapshot` included |
| `core/combat/simulator-view.ts` | the six `AdminCombatSimulator…Wire` types, `AdminCombatSimulatorView` (`AdminCombatSimulatorDataResponse`) |

- **The client keeps every name.** The 22 changed endpoint modules re-export the core types under their old names: a script compared the exported names of each module before and after. `packages/api-client/src/index.ts` did not need a change.
- **No `app/`, `core/` or `content/` file imports `@eoneom/api-client`** any more, specs and `app/test-support/` included.

**Deviations**

- **More types moved than the app imported.** A moved type takes the types it is built from, so each module's read models moved together. `GuildExclusiveInfo` (client `endpoints/shared/guild-exclusive.ts`) also moved, because the moved `withGuildInfo` returns it. So did `AdminCombatSimulatorTechnologyLevelsWire`, kept with the other wire types.
- **Inline bodies got a name.** `AdminGuildsResponse` and `AdminBugReportsResponse` wrapped an inline body. The app read it with `Extract<…, { status: 'ok' }>['data']`. The bodies are now `AdminGuildsView` and `AdminBugReportsView`, which the queries return directly.
- **`Resource`.** The core views import `Resource` from `../../shared/resource` (type only, relative). It has the client's shape. The observability view declares the client's `WarehouseCapacity` shape (plastic, mushroom) as a local type, because `shared/resource`'s has an optional `water`.

### §6 Smaller edges

- **Rate limit.** `BugReportError.RATE_LIMITED = 'request:rate-limited'` is thrown by `app/command/bug-report/create.ts`. In `web/middleware/error.ts` the 429 entry is now keyed by `BugReportError.RATE_LIMITED`. TypeScript refuses two computed keys with the same value (TS1117), and `RequestError.RATE_LIMITED` no longer goes through the middleware: login, signup and the rate-limit middleware answer it themselves. `web/bug-report-routes.spec.ts` checks that a player over the limit gets HTTP 429 with `error_code` `RequestError.RATE_LIMITED`.
- **Build id.** `adapter/build-id.ts` takes the web dist folder: `serverBuildId(dist_dir)`. `Factory.getBuildId()` passes `webDistDir()`. The command spec now stubs `Factory.getBuildId`, and `adapter/build-id.spec.ts` covers the reader (env first, `version.json`, `null`, read once).
- **`troop-label.ts`** imports `TroopCode` from `../../troop/constant/code`, and so does its spec.

**Deviation**

- **`adapter/factory.ts` imports `#web/config`** for `webDistDir()`. The edge moved from `build-id.ts` to the locator, which push 3 replaces with `src/wiring.ts`. Push 2's adapter rule must exempt `adapter/factory.ts` until then.

### §7 Lint rules

Added to the root `eslint.config.js`:

| Files | Rule | Forbidden |
| --- | --- | --- |
| `apps/server/src/core/**/*.ts`, `apps/server/src/content/**/*.ts` | `no-restricted-imports` | `#app/`, `#command/`, `#query/`, `#adapter/`, `#web/`; `@eoneom/api-client` and `@eoneom/api-client/*`; relative paths into `app/`, `adapter/` or `web/`; `express`, `ws`, `kysely`, `pg`, `pg-boss`, `pino`, `fs`, `net`, `http`, `child_process` (with or without `node:`) |
| `apps/server/src/core/**/*.spec.ts`, `apps/server/src/content/**/*.spec.ts` | `no-restricted-imports` | the same, except `#app/test-support/` |
| `apps/server/src/web/**/*.ts`, except the specs, `handler/health/ready.ts` and `middleware/rate-limit.ts` | `no-restricted-imports` | `#adapter/` |
| (same) | `no-restricted-syntax` | `Factory.getRepository()`, `Factory.get…Port()`, `Factory.getWorldEventService()`, `Factory.getRelicContent()`, `Factory.getExplorationContent()` |

Each message names slice 073 and what the layer may import.

**Manual checks.** Each probe made `yarn lint` fail and was reverted:
- `#adapter/factory` in `core/objective/view.ts`: 1 error;
- `#query/generic` in `content/guilds/index.ts`: 1 error;
- `#adapter/factory` plus `getGuildPort`, `getRepository`, `getWorldEventService`, `getRelicContent`, `getExplorationContent` and `getLogger` in `web/handler/alliance/get.ts`: 6 errors. `getLogger` is allowed, so the 6 are the import and the five getters.

Checked with `eslint` on one file:
- a core file with `node:fs`, `@eoneom/api-client` and `../../app/…` imports: one error each;
- a core spec importing `#query/…` and `#app/query/…`: both refused, while `#app/test-support/…` stays allowed.

**Deviations**

- **Aliases are matched with `regex`.** A `group` entry is a gitignore pattern, where a leading `#` starts a comment. The first `#adapter/*` probe passed lint silently.
- **`#query/*` is forbidden too.** It is the `app/query` alias, which the spec's list left out.
- **Domain specs may import `#app/test-support/*`.** Nine core specs use its pure fixtures (`ai-state.ts`, `exploration-content.ts`, which import only `core` and `content`).
- **Web specs are exempt from the web rule.** Seven of them import `#adapter/factory` to mock the locator. This follows the locked decision « Specs and `test-support/` may import adapters ».

### Tests and checks

New specs:
- `app/query/alliance/mine.spec.ts`, `app/query/guild/exclusive-info.spec.ts` and `app/query/occupation/list.spec.ts`;
- `app/query/city/get-view.spec.ts` and `app/query/outpost/get-view.spec.ts`;
- `app/query/admin/combat-simulator.spec.ts` and `adapter/build-id.spec.ts`;
- a mist case in `app/query/world/map-queries.spec.ts` and the 429 case in `web/bug-report-routes.spec.ts`.

Results:
- **Server:** 368 files, 2,586 tests passed (+7 files, +20 tests).
- **Web:** 203 files, 1,376 tests passed.
- **Coverage:** server 86.28 / 75.99 / 86.07 / 86.4 (statements / branches / functions / lines), web 86.07 / 75.96 / 82.95 / 88.61. Both hold their thresholds.
- **Other checks:** `yarn client:build && yarn build` (landing page 156.66 kB gzip), `yarn typecheck`, `yarn lint` and `yarn knip` pass.

## Implementation notes — push 2

Push 2 covers §4 and the `adapter` row of §7. No migration, no data step, no route or response change. Push 3 (`Factory`, composition root, app rule, the `CLAUDE.md` vocabulary and Server section, the 072 cross-reference) is not started.

### §4 Feature ports into `app/`

Every file moved with `git mv`, so `git log --follow` keeps its history.

| From (`adapter/`) | To (`app/`) |
| --- | --- |
| `fog/engine.ts`, `guild/engine.ts`, `occupation/engine.ts`, `territory/engine.ts` | `service/{fog,guild,occupation,territory}/engine.ts` |
| `world/route.ts` | `service/route/terrain.ts` |
| `relic/port.ts`, `relic/world.ts` | `service/relic/engine.ts`, `service/relic/world.ts` |
| `resource-route/engine.ts`, `field/engine.ts`, `terraform/engine.ts` | `service/{resource-route,field,terraform}/engine.ts` |
| `world-event.ts` | `service/world-event/create.ts` |
| `exploration/story-grant.ts`, `story-state.ts`, `relic-excavation.ts`, `story.spec.ts` | `service/exploration/` |
| `player-achievement.ts` | `service/objective/player-achievement.ts` |
| `{field,fog,guild,occupation,relic,resource-route,terraform,territory}/neutral.ts`, `world/open-route.ts` | `test-support/neutral/{field,fog,…,territory,open-route}.ts` |

- **Importers.** `adapter/factory.ts`, `test-support/vitest-setup.ts`, 8 `app/test-support/*-world.ts` files and 8 specs changed their import paths only. Class names are unchanged.
- **What stays in `adapter/`**, checked against the tree: `database/**`, `job-queue/**` (queues, workers, `register-workers.ts`, polling, retention), `logger.ts`, `lock.ts`, `rate-limiter.ts`, `exploration/random.ts` (`CryptoRandomSource`), `build-id.ts`, `admin/player-names.ts`, `objective/recorder.ts`, `battle-record.ts`, `world/preview.ts` and `factory.ts` (until push 3). None of them imports an `app/` command, query, saga or service, except `register-workers.ts` and `factory.ts`.

**Lazy imports**

The audit counted 14 `await import()`; the tree had 13. Eight became static imports, five stay.

| File | Lazy imports | Now |
| --- | --- | --- |
| `service/occupation/engine.ts` | 7 (`occupation/{shared,arrival,end,tribute}`, `query/occupation/view`) | static |
| `service/territory/engine.ts` | 1 (`territory/post-alert`) | static |
| `service/field/engine.ts` | 2 (`troop/encounter`, `troop/post/merge`) | kept |
| `service/world-event/create.ts` | 3 (`world-event/story`, `world-event/lifecycle`) | kept |

- **The kept imports guard a cycle, though not the boot.** The cycles are `adapter/factory` → `service/field/engine` → `command/troop/encounter` → `adapter/factory`, and `adapter/factory` → `service/world-event/create` → `command/world-event/{story,lifecycle}` → `adapter/factory`. With all 13 imports static, the server bundle still loads and `module-graph.spec.ts` passes.
- **What breaks is the specs.** `test-support/vitest-setup.ts` imports the factory, and so every module the factory reaches statically. A spec's `vi.mock` never replaces a module that is already loaded. Static field imports load `combat/apply-battle-outcomes` and `communication/report/create-battle`, which 7 spec files mock (54 tests fail). Static world event imports load `site/spawn`, `query/world-event/horde-sizing` and `troop/movement/create`, which 2 spec files mock. Each kept import has a comment naming its cycle and this reason.
- **The 8 static imports change no mock.** A script listed the modules the vitest setup reaches before and after: the 9 new ones include no module that any spec passes to `vi.mock`.

**Deviations**

- **8 neutral files, not 9.** There are 8 `*/neutral.ts` files plus `world/open-route.ts`: 9 files in all.
- **Neutral file names lose the suffix.** They are `test-support/neutral/<feature>.ts`, since the folder already says « neutral ».
- **`exploration/random.ts` stays where it is.** It is the crypto random source, so it stays in `adapter/`, although its folder now holds nothing else.
- **`exploration/story.spec.ts` moved too.** It tests the story grant and story state ports.
- **New engine specs.** Coverage leaves `adapter/**` out, so the moved files now count towards the thresholds, and statements fell to 85.75 % (threshold 86). `service/route/terrain.spec.ts` (plan, costs, passability, the reach cache by bucket, its lifetime, LRU eviction and one cache per path finder), `service/guild/engine.spec.ts` (bonuses, membership, profile, dormancy, guild building and relay levels, engineer speed, raised codes) and `service/occupation/engine.spec.ts` (the repository reads: open occupations, occupied cities, répit, departure role, recruit cost, map marks) cover the reads these ports had no spec for. The command delegations of the occupation engine stay covered by the occupation specs.

### Module graph

`src/module-graph.spec.ts`:

1. **Every module, eagerly.** `import.meta.glob(…, { eager: true })` loads every module of `core/`, `content/`, `app/` and `adapter/`. It leaves out the specs and `adapter/database/migrate-cli.ts`, a script that migrates the database when loaded. No other module of these folders runs code at top level beyond constants.
2. **The boot order.** It reads the static imports of `src/index.ts` in order, without `./load-env`, calls `vi.resetModules()` and imports each into the empty registry. That is the order in which the server meets its modules.

- **How a cycle shows.** In a cycle, the module entered last runs first and sees the other's exports as `undefined`. The server bundle (rolldown, CommonJS) declares every module's bindings with `var`, so it behaves like the vitest runner, without a TDZ error. A class that extends such an export, or a call on it at top level, throws. A read that only yields `undefined` goes unnoticed, at boot as in the spec.
- **Probes, each reverted.** Each made the spec fail:
  - two new `app/` files, one extending a class of the other, the importer first in glob order: the eager load fails (« Class extends value undefined »);
  - the same pair entered from `src/index.ts` in the order that breaks, and in glob order in the order that does not: only the boot-order case fails. The first version of the import parser skipped a side-effect import, so it was fixed.

**Boot check on the built server.** A scratch script (not committed) loaded `apps/server/dist/index.js` with `pg`, `pg-boss` and `dotenv` stubbed: no `.env` read, no connection. The stubbed `pg` answers a promise that never settles.
- The bundle loaded, and the boot ran until its first database call (« connecting to postgres... »).
- The same check failed with « Class extends value undefined » on the probe pair imported from `src/index.ts`.
- It passed with all 13 lazy imports static.

### §7 Lint rule

Added to the root `eslint.config.js`:

| Files | Rule | Forbidden |
| --- | --- | --- |
| `apps/server/src/adapter/**/*.ts`, except `job-queue/register-workers.ts` and `factory.ts` | `no-restricted-imports` | `#web/`, `#command/`, `#query/`, `#app/command/`, `#app/query/`, `#app/saga/`, `#app/service` and `#app/service/` (regex); relative paths into `web/`, `app/command/`, `app/query/`, `app/saga/` or `app/service/` |

The message names slice 073, what `adapter/` may import (`app/port/`, `app/event-bus`, `Factory`, `core/`, `content/`, `shared/`, other adapters, the infrastructure packages) and the one driving adapter.

- **`factory.ts` is exempt** until push 3 (push 1 deviation): it builds the moved feature ports from `app/service/` and reads `webDistDir()` from `#web/config`.
- **Adapter specs are under the rule.** None imports an `app/` command, query, saga or service once `story.spec.ts` moved. `#app/test-support/` stays allowed. The locked « specs may import adapters » decision is about the other direction.
- **`#app/service` itself (the `AppService` file) is forbidden too.** It is app-level logic, like `app/service/`.

**Manual check.** Six imports added to `adapter/lock.ts` gave 6 errors and failed `yarn lint`, then were reverted: `#app/command/map/reveal`, `#app/service`, `#web/config`, `#query/world/world-cells`, `../app/saga/finish/movement` and `#app/service/fog/engine`. A seventh, `import type` from `#app/port/fog`, stayed allowed. `#app/command/…` in `adapter/lock.spec.ts` was refused too (eslint on the file).

### Tests and checks

- **Server:** 372 files, 2,612 tests passed and 2 skipped. New: `module-graph.spec.ts` (2), `service/route/terrain.spec.ts` (5), `service/guild/engine.spec.ts` (12) and `service/occupation/engine.spec.ts` (6).
- **Web:** 203 files, 1,376 tests passed.
- **Coverage:** server 86.1 / 76.1 / 85.45 / 86.22 (statements / branches / functions / lines), web 86.06 / 75.97 / 82.95 / 88.61. Both hold their thresholds.
- **Other checks:** `yarn client:build && yarn build` (landing page 156.66 kB gzip), `yarn typecheck`, `yarn lint` and `yarn knip` pass.

**Left for push 3:** the moved `app/service/` files still import `#adapter/factory`, and `CLAUDE.md` still lists « engines behind ports » under `adapter/`. Both are done in push 3.

## Implementation notes — push 3

Push 3 covers §5, the `app` row of §7, the `CLAUDE.md` Server section and vocabulary, and the 072 cross-reference. No migration, no data step, no route or response change.

### §5 `Factory` in `app/` and the composition root

- **Move.** `adapter/factory.ts` → `app/factory.ts` with `git mv`. The class keeps its name, its getters and its setters. 511 files changed `#adapter/factory` to `#app/factory`: `app/`, the specs, `test-support/`, `web/`, `adapter/` and the two scripts. About 500 of them changed that line only.
- **Providers.** `Factory.wire(providers)` stores an `InfrastructureProviders` object (exported from `app/factory.ts`). Each infrastructure getter calls its provider on first use and keeps the instance, as before. The loggers, the build id and the admin names call their provider on every call, as before. A getter whose provider is missing throws `factory: <provider> is not wired`, for example `factory: repository is not wired`.
- **App-level getters** build their `app/` implementation inside `Factory`, as before: the feature ports, the world event service and port, the event bus (it takes a logger from the logger provider), the player achievement, story and relic excavation ports, and the relic and exploration content.
- **`src/wiring.ts`, `wireServer()`.** It registers the providers of the §5 table. Every provider is a closure, so wiring connects to nothing. Calling it again replaces the providers with equal ones and keeps the instances already built.
- **Callers.** `wireServer()` is the first statement of each entry point:
  - `src/index.ts`: before the boot IIFE, right after its imports;
  - `scripts/set-password.ts`: first line of `main()`;
  - `scripts/ai-simulate.ts`: first dynamic import of `main()`, before the in-memory queue replaces the wired one;
  - `adapter/database/migrate-cli.ts`: first line of `main()`;
  - `src/test-support/vitest-setup.ts`: once at load, then the `beforeEach` hooks bind the neutral ports, as before.

  The other scripts use no `Factory`: `db-reset.ts` uses `pg` directly, `world-preview.ts` only `core/` and `adapter/world/preview.ts`, and `timing-check.mts`, `start.mjs` and `flatten-dist.mjs` none of them.

**Deviations**

- **One more provider, `transaction`.** `Factory.runInTransaction` and `Factory.afterCommit` called `withTransaction` and `afterCommit` from `adapter/database/context.ts`. `app/` cannot import an adapter, so they now go through a new port, `app/port/transaction.ts` (`TransactionPort`: `run`, `afterCommit`). The composition root binds it to the same two functions. `Factory.afterCommit` still wraps the callback and logs its errors under `adapter:after-commit`, so the log lines do not change.
- **`migrate-cli.ts` calls `wireServer()`.** The §5 list of callers left it out. `migrate.ts` logs through `Factory.getLogger`, so `yarn db:migrate` would otherwise fail with `factory: logger is not wired`. This entry point lives in `adapter/` and imports `../../wiring`, which the adapter rule does not forbid. It is an entry point, like `src/index.ts`.
- **`Factory.wire()` is a public static method.** It is the one way to register providers. `scripts/ai-simulate.ts` still replaces the private `jobQueue` field with `Object.assign`. The field keeps its name for that reason, with a comment.

### Lazy imports

The 5 `await import()` that push 2 kept are still needed. The cycles are now inside `app/`: `app/factory` → `service/field/engine` → `command/troop/encounter` → `app/factory`, and `app/factory` → `service/world-event/create` → `command/world-event/{story,lifecycle}` → `app/factory`.

As in push 2, they do not guard the boot. They guard the specs: `vitest-setup.ts` loads `wiring.ts` and so `app/factory.ts`, and a spec's `vi.mock` never replaces a module that is already loaded. Checked again by making them static, then reverting:
- field: 54 tests fail in 7 files (the battle outcome specs);
- world event: 5 tests fail in 2 files (`world-event.spec.ts`, `drift.spec.ts`).

The comments in both files now name `app/factory`.

### Wiring and module graph specs

- **`src/wiring.spec.ts`** (17 tests). It replaces `pg` and `pg-boss` with classes that count connections and starts. Each case loads a fresh `Factory` (`vi.resetModules()`), because the vitest setup already wired the shared one. The cases:
  - after `wireServer()`, every `get…` method of `Factory` (30, listed at run time) returns a value, with no query and no pg-boss start;
  - each provider builds the §5 adapter class;
  - a second `wireServer()` keeps the built repository and job queue (one `Pool` in all);
  - before `wireServer()`, each of the 13 infrastructure entry points throws `factory: <provider> is not wired`, `runInTransaction` and `afterCommit` included;
  - the content getters and a feature port need no provider.
- **`src/module-graph.spec.ts`.** It now asserts `./app/factory.ts` and loads `./wiring.ts` eagerly too. In boot order, it expects `./wiring` and `#app/factory` among the entry imports. It imports them into an empty registry without calling `wireServer()`. So a `Factory` getter called at a module's top level would now fail this case with « not wired ».

### §7 Lint rule

Added to the root `eslint.config.js`:

| Files | Rule | Forbidden |
| --- | --- | --- |
| `apps/server/src/app/**/*.ts` | `no-restricted-imports` | `#adapter/`, `#web/` (regex); relative paths into `adapter/` or `web/`; `@eoneom/api-client` and `@eoneom/api-client/*`; `express`, `ws`, `kysely`, `pg`, `pg-boss`, `pino`, `fs`, `net`, `http`, `child_process` (with or without `node:`) |
| `apps/server/src/app/**/*.spec.ts`, `apps/server/src/app/test-support/**/*.ts` | `no-restricted-imports` | the same, except `#adapter/` and relative paths into `adapter/` |

- **Messages.** Each names slice 073 and what `app/` may import: `core/`, `content/`, `shared/`, `app/` itself, `node:crypto` and `node:events`. It also names the composition root, which registers the adapters.
- **Adapter rule.** The `adapter/factory.ts` exemption is gone, since the file is gone. Only `job-queue/register-workers.ts` is still exempt.
- **No layer rule for the entry points.** `eslint --print-config` gives no `no-restricted-imports` rule for `src/index.ts` and `src/wiring.ts`.

**Manual check.** Nine imports added to `app/command/building/cancel.ts` made `yarn lint` fail, then were reverted:
- 7 errors: `#adapter/lock`, `#web/config`, `@eoneom/api-client/src/endpoints/city/get`, `node:fs`, `express`, `pg` and `../../../adapter/logger`;
- no error for `node:crypto` and `node:events`, which stay allowed.

The same check on one spec (`app/query/troop/list.spec.ts`) and one fixture (`app/test-support/fog.ts`): `#adapter/lock` was allowed, while `#web/config` and `pg` were refused.

**Deviations**

- **`discovery.spec.ts` moved to `web/handler/building/`.** The Reliquaire discovery spec tests the app command `assertBuildingDiscovered`, the query `hasRelicClue` and the web helper `withRelicDiscovery`. An app spec may not import `web/`, but `web/` may import `app/`, so the whole file moved with `git mv`. Its cases are unchanged.
- **One assertion left `app/query/troop/list.spec.ts`.** Its last case also ran `troopListResponseMapper` (`web/`) on the query result. That mapping is covered by `web/handler/troop/list/city.spec.ts`. The case still checks that the list query's costs and requirements equal the details query's.
- **`app/test-support/objective-world.ts`** no longer imports the `Kysely` type. Its cast uses `Parameters<typeof setRootDatabase>[0]`.
- **One inline exemption.** `app/command/gather/pulse-queries.spec.ts` imports `kysely`. It is an integration test that drives `PostgresRepository` through a scripted Kysely driver. The import carries an `eslint-disable-next-line no-restricted-imports` with that reason, so the rule's spec exemption stays limited to adapters.

### Boot check on the built server

A scratch script (not committed) loaded `apps/server/dist/index.js` with `pg`, `pg-boss` and `dotenv` stubbed: no `.env` read, no connection, a `pg` promise that never settles. The boot reached « connecting to postgres... », with no « not wired » and no initialisation error.

The scripts are not bundled (`tsx`), so the same stubs were preloaded with `tsx --require`:
- `set-password.ts` (a name, and a password on stdin) reached « connecting to postgres... »;
- `migrate-cli.ts` and `ai-simulate.ts` (on a scratch URL) stopped on the never-settling connection, with no error.

### Tests and checks

- **Server:** 373 files, 2,629 tests passed and 2 skipped (+1 file, +17 tests: `wiring.spec.ts`).
- **Web:** 203 files, 1,376 tests passed.
- **Coverage:** server 86.16 / 76.17 / 85.59 / 86.29 (statements / branches / functions / lines), web 86.06 / 75.97 / 82.95 / 88.61. Both hold their thresholds.
- **Other checks:** `yarn client:build && yarn build` (landing page 156.66 kB gzip), `yarn typecheck`, `yarn lint` and `yarn knip` pass.

### Deploy risks

- **Boot order.** Every `Factory` getter now needs `wireServer()` first. The server entry calls it before the boot IIFE. The boot-order case of `module-graph.spec.ts` would catch a getter called at import time. The boot check above ran the real bundle until its first database call.
- **Players.** Nothing visible changes: same adapters, same lazy creation, same log components. No in-flight job, movement or event is touched.
