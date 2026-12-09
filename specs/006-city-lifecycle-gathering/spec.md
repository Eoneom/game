# Slice 006 — City lifecycle and passive gathering

**Status**: As implemented on `main` (brownfield).

**Index**: City lifecycle & gathering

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

Tests: `apps/server/src/web/handler/city/{list,get,settle}.spec.ts`, `apps/server/src/app/command/city/settle.spec.ts`, `apps/server/src/app/command/gather/pulse.spec.ts`, `apps/server/src/app/command/gather-parity.spec.ts`, `apps/server/src/core/resources/service.spec.ts`, `apps/server/src/adapter/database/repository/resource-stock.spec.ts`, `apps/server/src/app/query/city/*.spec.ts`.

## Background jobs

| Queue | Worker | Behavior |
| --- | --- | --- |
| `city.resources.gather` | `progressGatherAllCities` | Gathers every city in one bulk pass (since [`072`](../072-performance-and-quality/spec.md) §4); reschedules self on `CITY_RESOURCES_GATHER_INTERVAL_MS` |

Boot: `index.ts` calls `ensureCityResourcesGatherScheduled`. Worker registration: `adapter/job-queue/register-workers.ts`.

Since [`072`](../072-performance-and-quality/spec.md) §4 the per-city `cityGather` command is gone. `progressGatherAllCities` loads the production inputs of every city once with `loadCityProductionInputs` (`app/service/production.ts`), and the stocks with `resource_stock.listByCellIds`. It computes earnings with the pure `cityEarningsPerSecond` and capacity with `cityWarehousesCapacity` (`core/production/city.ts`). `gatherSettlements` (`app/command/gather/pulse.ts`) applies `ResourcesService.gatherResourceStock` (plasma and water uncapped; plastic/mushroom capped, and a stock already above capacity gains nothing and never shrinks, slice [`035`](../035-faction-exchange/spec.md)); takes the occupation tribute (070); credits every stock to write with one `resource_stock.creditGathered` (a delta write); and emits `AppEvent.CityResourcesGathered` when the stock grew. See « Gathering precision (fix, 2026-12-06) » below. HTTP reads use `ProductionService` (same loader, one city).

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

## Gathering precision (fix, 2026-12-06)

**Why.** Production measurements (2026-12-06, one city, about 290 s between two stock reads) against the rates the game computes and displays:

| Resource | Shown | Credited | Gap |
| --- | --- | --- | --- |
| Plastic | 18.42/s | 17.60/s | −4.5 % |
| Mushroom | 21.62/s | 20.64/s | −4.5 % |
| Plasma | 0.17/s | 0.149/s | −12 % |

17 of the 22 settlement stocks had a `last_plasma_gather` (and 18 a `last_water_gather`) frozen for hours, up to 7 days.

Three defects caused this in `ResourcesService.gatherResourceStock`:
- each pulse floored the elapsed seconds and then the units, and reset the clock to the pulse instant, so the leftover fraction was dropped every pulse (every few seconds);
- a resource with no production never moved its clock, so the first gather after it started producing (first Inducteur or Purificateur level, an outpost gaining production) credited the whole idle time at the new rate;
- the pulse wrote absolute amounts read before tribute and other work, so a spend committed between the pulse's read and its write was undone.

Rates, costs and displayed numbers do not change: players now receive what is displayed. No migration.

### Rules

1. **Whole units, nothing dropped.** A resource produced at `rate` per second earns its k-th unit at the instant `k × 1000 / rate` ms since the epoch: an absolute grid. A gather credits the units of the grid in `(last, at]`, `floor(at × rate / 1000) − floor(last × rate / 1000)`, and moves the clock to `at`. The fraction of a unit in progress is implicit in the grid, so it carries over. Over any run of gathers the credited total is `floor(rate × elapsed)` within one unit, whatever the pulse spacing. A rate change shifts the grid by less than one unit. While no whole unit is due, the clock stays where it is.
2. **Idle clocks follow time.** A resource whose rate is ≤ 0 moves its clock to `at` with nothing credited, so a later rate never pays for the idle time.
3. **Warehouses** (plastic and mushroom; plasma and water are not capped):
   - a stock at or above capacity gains nothing, and its clock moves to `at`: production while full is lost, as before;
   - when the whole units would exceed capacity, the stock fills to capacity and the clock moves to `at`: the excess is lost;
   - a stock above capacity (an exchange delivery, slice 035) never shrinks.
4. **A settlement that starts producing gathers from that instant.** The pulses skip camps (temporary outposts), so a camp's stock keeps the clocks it had when it was set up. `outpostSetPermanent` and `citySettle` start the four clocks at the instant the camp becomes a permanent outpost or a city (`ResourceStockEntity.startGatheringAt`), amounts unchanged. Before, the first pulse credited the days spent as a camp at the new rates.

`gatherResourceStock` returns `changed` and `write` separately:
- **changed**: an amount grew. It drives the tribute (070) and the `*ResourcesGathered` events. A full warehouse no longer emits an event every pulse; the web HUD ticks from its last fetch and stops at capacity, so it does not need one.
- **write**: the pulse must write the row. That is the case when an amount grew, when the clock of a producing resource moved (a full warehouse), or when an idle resource's stored clock lags by `IDLE_GATHER_CLOCK_REFRESH_MS` (60 s) or more. A fully idle settlement is written about once a minute instead of every pulse, and a rate that starts later pays for at most about a minute of idle time.

The HTTP reads (`GET /city/:id`, `GET /outpost/:id`, the admin system-player stats) call the same gather « as of now » without saving, so they show what the next pulse credits.

**Deviation from the plan.** The plan advanced the clock by the time the whole units took, `last + ceil(units × 1000 / rate)`. The clock is a whole millisecond, so that rounding loses up to 1 ms per pulse and per resource. Simulated over 1,000 pulses every 6 s at 18.42/s, it credits 11 units fewer than `floor(rate × elapsed)`; over 100,000 irregular pulses, 91 fewer. The absolute grid has no such drift: within one unit in every simulated case.

### Delta write

`gatherSettlements` (`app/command/gather/pulse.ts`) sends, for every stock to write, what it gathered after tribute (`after − before`, each ≥ 0 since a tribute never takes more than was produced), the warehouse capacities (whole units) and the four new clocks. `resource_stock.creditGathered` (port in `app/port/repository/resource-stock.ts`, renamed from `updateMany`) applies them in one statement per 5,000 stocks:

```sql
update resource_stock as stock set
  plastic = greatest(stock.plastic, least(stock.plastic + gathered.plastic, gathered.plastic_capacity)),
  mushroom = greatest(stock.mushroom, least(stock.mushroom + gathered.mushroom, gathered.mushroom_capacity)),
  plasma = stock.plasma + gathered.plasma,
  water = stock.water + gathered.water,
  last_plastic_gather = gathered.last_plastic_gather,
  last_mushroom_gather = gathered.last_mushroom_gather,
  last_plasma_gather = gathered.last_plasma_gather,
  last_water_gather = gathered.last_water_gather
from (values ($1::uuid, $2::double precision, …, $11::timestamptz), …) as gathered (id, plastic, mushroom, plasma, water,
  plastic_capacity, mushroom_capacity, last_plastic_gather, last_mushroom_gather, last_plasma_gather, last_water_gather)
where stock.id = gathered.id
```

Commands still read a stock, spend, refund or deposit, and save it with `updateOne`: absolute amounts, clocks unchanged. There are two possible orders:
- **(a) A command writes between the pulse's read and its write.** The pulse's `UPDATE` applies to the committed row: Postgres re-reads a row updated concurrently, and waits for an uncommitted one. The pulse's gain lands on top and the spend is kept.
- **(b) The pulse writes between a command's read and the command's write.** The command writes its absolute amounts and the old clocks. The pulse's credit is erased, but its clocks go back with it, so the next pulse credits that time again. For a full warehouse this can credit the few seconds of the window as production.

Checked on a scratch copy of the local database with two connections: a spend of 400 committed between the pulse's read and its write, or still in flight when the pulse writes, leaves `1000 − 400 + 110`. In order (b), the command's amounts and old clocks win.

**Tests**
- `core/resources/service.spec.ts`: carry-over at 0.17/s, 18.42/s and 21.62/s over 1,000 regular or irregular pulses; an hour of 5-second pulses at the measured rates; the clock kept while no unit is due; idle clocks and the 60 s refresh; `at < last`; a full and a filling warehouse; a stock above capacity.
- `app/command/gather/pulse.spec.ts`: written vs changed vs events, tribute only on changed stocks, the idle refresh, and a spend kept when it lands between the read and the write.
- `adapter/database/repository/resource-stock.spec.ts`: the compiled SQL and the batches.
- `app/command/gather-parity.spec.ts`: the reference changed once, on purpose. The stocks after the second and third pulses gain the 1–2 units that were dropped before, and full warehouses no longer emit events. The first-pulse test now checks that the pulse stores exactly the stock the reads announced at the same instant, within one unit of `rate × 60 s`.

## Troop upkeep (slice 077)

The gathering pulse is unchanged. Every game minute `troop.upkeep` debits city mushroom with `resource_stock.debitMushroom` (a delta, never below 0, clocks untouched). `GET /city/:city_id` adds `upkeep: { mushroom_per_second, charged }`, the city's Upkeep share; `earnings_per_second` stays gross. See [`077`](../077-troop-upkeep/spec.md).

## Coupole antiradiations (slice 076)

The Coupole antiradiations (`radiation_dome`) counts in the building level cap like any other building. While a storm covers the city, the storm multiplier is `0.70 + 0.04 × level` (0.90 at level 5). See [`076`](../076-favourable-weather-and-seeding/spec.md).
