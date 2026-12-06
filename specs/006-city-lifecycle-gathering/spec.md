# Slice 006 — City lifecycle and passive gathering

**Status**: As implemented on `main` (brownfield).

## Summary

Players own **cities** anchored to world cells. Signup creates the first city; additional cities are founded via **settle** (settler troop on an explored cell). **Passive gathering** accrues plastic/mushroom/plasma/water (water since slice [`035`](../035-faction-exchange/spec.md), from the `water_purifier`) into per-cell resource stock on a recurring pg-boss job, capped by warehouse capacity. Successful gather emits `city:resources-gathered` on the app event bus (WebSocket fan-out in [`017`](../017-realtime-websocket/spec.md)).

**Depends on**: world grid ([`005`](../005-world-grid-visibility/spec.md)), resources ([`015`](../015-resources-model/spec.md)), buildings for earnings/capacity ([`007`](../007-buildings-upgrade-queue/spec.md)). **Out of scope**: building upgrades, troop recruitment (other slices).

## HTTP

| Method | Path | Auth | Handler |
| --- | --- | --- | --- |
| `GET` | `/city` | yes | `cityListHandler` |
| `GET` | `/city/:city_id` | yes | `cityGetHandler` |
| `POST` | `/city` | yes | `citySettleHandler` |
| `PUT` | `/city/:city_id/combat-strategy` | yes | `citySetCombatStrategyHandler` — garrison defense strategy, see [`009`](../009-troops-stationary/spec.md#garrison-defense-strategy-024) |

Handler validation uses `RequestError` for missing ids/names where applicable (`city_id:not-found`, etc.).

**Settle** (`POST /city`): body includes `name`, `cell_id` (and related fields per api-client). Command-level errors (ownership, limits, settler, outpost conflicts) surface as `CityError` via error middleware → HTTP **200** + `status: nok`.

| `CityError` | When (from `core/city/error.ts` + tests) |
| --- | --- |
| `city:already-exists` | Cell already has a city |
| `city:not-found` | Unknown city |
| `city:not-enough-resources` | Insufficient stock for an action requiring payment |
| `city:not-enough-space` | Building level cap on main cell |
| `city:not-owner` | Player does not own city |
| `city:limit-reached` | `CITY_COUNT_LIMIT` exceeded |
| `city:no-settler-available` | No settler stack on target cell |
| `city:cannot-settle-on-permanent-outpost` | Permanent outpost blocks settle |

Tests: `apps/server/src/web/handler/city/{list,get,settle}.spec.ts`, `apps/server/src/app/command/city/settle.spec.ts`, `apps/server/src/app/command/gather/pulse.spec.ts`, `apps/server/src/app/command/gather-parity.spec.ts`, `apps/server/src/app/query/city/*.spec.ts`.

## Background jobs

| Queue | Worker | Behavior |
| --- | --- | --- |
| `city.resources.gather` | `progressGatherAllCities` | Gathers every city in one bulk pass (since [`072`](../072-performance-and-quality/spec.md) §4); reschedules self on `CITY_RESOURCES_GATHER_INTERVAL_MS` |

Boot: `index.ts` calls `ensureCityResourcesGatherScheduled`. Worker registration: `adapter/job-queue/register-workers.ts`.

Since [`072`](../072-performance-and-quality/spec.md) §4 the per-city `cityGather` command is gone. `progressGatherAllCities` loads the production inputs of every city once with `loadCityProductionInputs` (`app/service/production.ts`), and the stocks with `resource_stock.listByCellIds`. It computes earnings with the pure `cityEarningsPerSecond` and capacity with `cityWarehousesCapacity` (`core/production/city.ts`). `gatherSettlements` (`app/command/gather/pulse.ts`) applies `ResourcesService.gatherResourceStock` (plasma and water uncapped; plastic/mushroom capped, and a stock already above capacity gains nothing and never shrinks, slice [`035`](../035-faction-exchange/spec.md)); takes the occupation tribute (070); writes every changed stock with one `resource_stock.updateMany`; and emits `AppEvent.CityResourcesGathered` when the stock changes. HTTP reads use `ProductionService` (same loader, one city).

## Domain rules

| Rule | Source |
| --- | --- |
| City count limit | `CityService.getCountLimit()` → `CITY_COUNT_LIMIT` |
| Main cell max building levels | `CityService.getMaximumBuildingLevels(extension_level)` → `MAIN_CITY_CELL_BUILDING_COUNT` + `CITY_EXTENSION_LEVELS_PER_LEVEL` × Agrandissement level (slice 074) |
| New city entity | `CityService.settle` / `CityEntity.initCity` |
| Starting stock on first city cell | `ResourcesService.firstCityCanonicalResourceStockState` |

## Web UI

`apps/web/src/modules/city/` — city dashboard, hooks, `ws-listener` for gather events; `city/root.tsx` for city-scoped layout. Since [`042`](../042-city-dashboard/spec.md) the city home `/city/$cityId/base/` is a dashboard of cards (`city/dashboard/`): production and warehouses, energy, the four queues, defense, exchange orders, movements and an incoming-attack alert. World map (`apps/web/src/modules/map/`) lists every city in the viewport via `GET /world/cells` `settlements.cities` (name label; faction-colored marker).

## API client

`packages/api-client` endpoints under `endpoints/city/`.

## World generation ([`055`](../055-world-generation/spec.md))

Cell coefficients come from the terrain table with feature modifiers and a ± 0.1 noise (055 §6); the water purifier now reads the cell's `water_coefficient` (it was always 1). Spawns pick a random livable cell (no sea, lake, peak, mountain nor drowned city) with no city.

## Terraforming ([`060`](../060-terraforming/spec.md))

The cell repository returns **effective** coefficients (`min(3.5, base + bonus)`, bonus from `cell_improvement`), so gathering, energy and the production breakdown read the improved values without change; `CellEntity` keeps `base_resource_coefficient`, `base_solar_coefficient` and `improvement`. New building `terraforming_station` (« Station de terraformation », family Spécial, max level 10, `central_inductor` 5 + `architecture` 6, plasma from level 1, no energy) with its project queue (`terraform_project`, one per city, `POST` / `DELETE /city/:city_id/terraform`); a captured city loses its running project, the cell keeps its bonus. Migration `00034_terraforming` adds level-0 station rows; system players never build it. The water purifier now really reads the cell's (effective) water coefficient: `BuildingService.getEarningsBySecond` still used 1 although the 055 note above said otherwise; `GET /city/:id` adds `water` to `cell_resource_coefficient`.

## Evidence index

| Area | Paths |
| --- | --- |
| Core | `apps/server/src/core/city/` |
| Commands | `apps/server/src/app/command/city/{settle,progress-gather-all}.ts`, `apps/server/src/app/command/gather/pulse.ts` |
| Production | `apps/server/src/core/production/`, `apps/server/src/app/service/production.ts` |
| Queries | `apps/server/src/app/query/city/` |
| Jobs | `apps/server/src/adapter/job-queue/city/gather.ts` |
| HTTP | `apps/server/src/web/handler/city/` |

## Territory (slice 065)

Cities claim the cells within 3 (Manhattan) of their seat from their founding (`city.claimed_since`); a cell already claimed stays with its owner. The first-city spawn skips claimed cells and prefers a site whose whole diamond is free. Settling a camp into a city is refused with `territory:cell-claimed` when the camp's cell now belongs to another player's territory. See [`065`](../065-territory/spec.md).

## Agrandissement de la ville (slice 074)

The building level cap is `150 + 50 × Agrandissement level` (base raised from 100). `AppService.getCityMaximumBuildingLevels` reads the city's `city_extension` row, so `GET /city/:city_id` `maximum_building_levels` follows it; `building_levels_used` leaves out the Enceinte, the Agrandissement and Surélévation levels. See [`074`](../074-city-extension/spec.md).
