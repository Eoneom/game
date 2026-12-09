# Slice 074 — Agrandissement de la ville

**Status**: Implemented on `main` (slice 074).

**Index**: Agrandissement de la ville: base building level cap 150, a structural construction outside the cap adds +50 per level (cost ×3 per level, max level 6)

## Summary

Every city has a fixed building level cap of 100 (`MAIN_CITY_CELL_BUILDING_COUNT`, slice [006](../006-city-lifecycle-gathering/spec.md)). The Enceinte and the Surélévation levels sit outside it.

- **The cap is reached.** The first city of the live alpha reached 100 / 100 on 2026-12-05. Its buildings can no longer grow: every card shows « Plafond de niveaux atteint » and the server answers `city:not-enough-space`.
- **The cap is what makes choices matter.** Per-building costs already grow fast (×1.4 to ×2.1 per level), but without a total cap a city would eventually raise every building, and cities would stop being specialised.
- **Cities should still be able to grow late in the game,** at a price that keeps very large cities rare.

What changes:

1. The base cap goes from 100 to **150** building levels per city.
2. A new structural construction, the **Agrandissement**, adds **+50** to its city's cap per level. It is not a building level: it is outside the cap, like the Enceinte.
3. Its cost **triples** at each level, and its build time doubles. Six levels at most, so a city tops out at **450** levels.
4. It uses the building upgrade queue, so extending a city delays its building upgrades.

**Depends on**:
- [006](../006-city-lifecycle-gathering/spec.md) (the cap);
- [007](../007-buildings-upgrade-queue/spec.md) (the upgrade queue);
- [014](../014-requirements-pricing/spec.md) (costs and requirements);
- [029](../029-city-defenses/spec.md) (the Enceinte, the model for a construction outside the cap);
- [034](../034-rankings/spec.md) (building value);
- [043](../043-catalogue-card-grids/spec.md) (catalogue cards);
- [056](../056-guilds/spec.md) (Surélévation);
- [070](../070-occupation/spec.md) (militia).

## Decisions (locked)

| Topic | Decision |
| --- | --- |
| Model | A new building code `city_extension`, a row in `building` like the Enceinte. It reuses the upgrade queue, cancellation and refund, the finish job, requirements, pricing and the catalogue cards. |
| Base cap | 150 levels (was 100). |
| Effect | `maximum_building_levels = 150 + 50 × extension level`. |
| Outside the cap | Its levels are not counted in `building_levels_used`, and it can start in a full city: it is the way out of a full city. |
| Cost | Plastic and mushroom, 5,000,000 each at level 1, ×3 per level. No plasma, no water. |
| Duration | 12 h of game time at level 1, ×2 per level, reduced by Architecture like every building. |
| Maximum | Level 6 (cap 450). Level 7 would cost 3.6 billion of each resource, more than a stock column can hold (Postgres `integer`, 2,147,483,647), so it could never be paid. |
| Requirement | Technology Architecture level 8. |
| Modifiers | Everything that applies to a building upgrade applies: Architecture, engineers (056), guild discounts. Surélévation does not: it is refused for the Agrandissement. |
| Value | It counts in the building value (034) at its cumulative cost, like the Enceinte: the « Général » and « Économie » rankings and the militia (070) grow with it. |
| Objectives | Finishing a level counts in `buildings_finished` like any construction. |

## Vocabulary (to add to `CONTEXT.md` on implementation)

| Term | Meaning | Avoid |
| --- | --- | --- |
| Agrandissement | A city's structural construction (`city_extension`): each level adds 50 to the city's building level cap. Outside the cap, not a building level. | expansion, extension building |
| Building level cap | The most building levels a city may hold: 150 plus 50 per Agrandissement level. The Enceinte, the Agrandissement and Surélévation levels are outside it. | max buildings, city size |

## 1. Building level cap

- **Formula.** `CityService.getMaximumBuildingLevels(extension_level)` returns `MAIN_CITY_CELL_BUILDING_COUNT + CITY_EXTENSION_LEVELS_PER_LEVEL × extension_level`, that is `150 + 50 × level`.
- **Reading it.** `AppService.getCityMaximumBuildingLevels({ city_id })` reads the city's `city_extension` row, instead of only checking that the city exists.
- **What counts.** `building_levels_used` stays the sum of finished levels, minus one per raised building (slice 056), and now leaves out both the Enceinte and the Agrandissement.

| Reader | Today | Change |
| --- | --- | --- |
| `adapter/database/repository/building.ts` `getTotalLevels` | Leaves out `city_wall` | Leaves out `city_extension` too. |
| `app/command/building/start-upgrade.ts` | Skips the cap check for `city_wall` | Skips it for `city_extension` too. Checks `isBelowMaxLevel` (level 6). |
| `app/service.ts` `getCityMaximumBuildingLevels` | Returns the constant | Returns the formula above for the city. |
| `app/query/city/get.ts` | `maximum_building_levels`, `building_levels_used` | Values from the two rows above. |
| `app/query/player/system/ai-state.ts` | `room = maximum − used − pending` | Pending Agrandissement levels are not counted in `pending_levels`; pending Enceinte levels stop being counted too. |
| `core/player/system/goal/generator.ts` (line ~2204, `ahead`) | Sums every building level | Leaves out `city_extension`. |
| `adapter/database/repository/player-counter.ts` (pacing reference `building_levels`) | Sums every building row | Leaves out `city_extension`. |
| `app/query/world/settlements.ts`, `app/command/map/sightings.ts` (`sumLevelsByCityIds`) | Sums every row, Enceinte included | Unchanged: an Agrandissement adds at most 6 to the shown total. |

**Example.** Ville (12, 40) at Agrandissement level 1:
- its cap is 200;
- with 180 building levels and its Enceinte at 8, the dashboard shows « 180 / 200 ».

## 2. The Agrandissement

| Level | Plastic | Mushroom | Duration (game time, before Architecture) | Cap after |
| --- | --- | --- | --- | --- |
| 1 | 5,000,000 | 5,000,000 | 12 h | 200 |
| 2 | 15,000,000 | 15,000,000 | 24 h | 250 |
| 3 | 45,000,000 | 45,000,000 | 48 h | 300 |
| 4 | 135,000,000 | 135,000,000 | 96 h | 350 |
| 5 | 405,000,000 | 405,000,000 | 192 h | 400 |
| 6 | 1,215,000,000 | 1,215,000,000 | 384 h | 450 |

- **Formula.** The usual one, `base × multiplier^(level − 1)` (`PricingService.getBuildingLevelCost`), with `building_costs[city_extension]`:
  - plastic and mushroom: base 5,000,000, multiplier 3;
  - duration: base 43,200 s, multiplier 2;
  - durations are divided by `gameTimeScale`.
- **Why 5,000,000 at level 1.** A city near 150 levels pays about 4 to 6 million of each resource for the next level of its production buildings and warehouses:
  - recycling plant level 26: 5.7 M plastic;
  - plastic warehouse level 15: about 4 M.
  
  The first Agrandissement costs about one such level and opens 50.
- **Warehouses brake it on their own.** Warehouse capacity doubles per level while the cost triples, so each Agrandissement needs about 1.6 more warehouse levels. Base capacity is `base × 2^level`.

  | Level | Plastic warehouse | Mushroom warehouse |
  | --- | --- | --- |
  | 1 | 11 | 11 |
  | 2 | 12 | 13 |
  | 3 | 14 | 14 |
  | 4 | 16 | 16 |
  | 5 | 17 | 18 |
  | 6 | 19 | 19 |

- **Level 6** costs 1.215 billion of each resource. A level-19 warehouse holds 2.1 billion (plastic) and 1.57 billion (mushroom), both under the `integer` limit.
- **Requirement.** Architecture level 8 (`core/requirement/constant/building.ts`).
  - Before that, the card shows « Requiert : Architecture niv. 8 » and « Masquer les verrouillés » hides it.
  - In production on 2026-12-05, the players' Architecture levels are 5, 5, 9 and 10; the only city at the cap belongs to a player at level 9.
- **Energy.** None: the Agrandissement is added to the buildings that consume no energy (`core/building/constant/energy.ts`).
- **Production and storage.** None.
- **Starting level.** 0 in every new city: `BuildingService.init` builds one row per `BuildingCode`. It is not a bootstrap level-1 building.
- **Capture.** It stays with the city, like every building (slice 024).

### Queue and cancellation

- **Queue.** The Agrandissement is queued and started like any building (`POST /building/upgrade`, `startBuildingUpgrade`, the finish job, `BUILDING_UPGRADE_QUEUE_LIMIT`). While it builds, no building upgrade runs in that city.
- **Starting in a full city.** A queue row of a building that would exceed the cap is skipped at start (`CityError.NOT_ENOUGH_SPACE`, `SKIPPABLE_START_ERRORS`). Rows queued behind an Agrandissement start once it is finished and the cap has grown.
- **Cancellation.** It refunds like any building upgrade (`getBuildingUpgradeRefund`).

## 3. Surélévation and guilds

- **Surélévation refuses the Agrandissement.** A raised Agrandissement level would add 50 levels for free.
  - `app/command/guild/params.ts` (service « Surélévation », `GuildServiceCode.RAISE`) answers `invalid` for `city_extension`, as it does for guild buildings.
  - `app/command/guild/board.ts` (own Surélévation, `POST /guild/raise`) refuses it with the same error.
- **Other guild effects.** Engineers and guild cost bonuses apply like on any building upgrade.

## 4. Value, militia and rankings

- **Building value.** `RankingService.buildingValue` sums `getBuildingLevelCost` over levels 1 to L, so the Agrandissement counts with no code change. At level 1 it is worth 10,000,000 resources.
- **Rankings.** It counts in « Général » and « Économie », which measure what a player has invested and still owns.
- **Militia.** The militia of a city (`cityFullMilitia`, `max(10, floor(points / 50))`, slice 070) grows with it, since a larger city is harder to hold.
- **AI pacing.** The ranking score that drives the pacing targets of system players grows with it too.

## AI and system players

- **When.** A system player's city queues an Agrandissement when all of these hold:
  - its `room` is 0;
  - its pacing target still asks for more building levels;
  - the requirement is met.
- **Where.** The step is added in the goal generator next to the building steps (`upgradeStep(ctx, city, BuildingCode.CITY_EXTENSION, …)`), with the reason « agrandissement ». It is priced and checked for affordability like every step.
- **Reference.** The level sums the pacing reads leave the Agrandissement out (section 1), so a human's Agrandissement raises the AI's target through the ranking score only, never as « levels ».
- **Today.** System player cities are far below 150 levels, so this branch will not run before they grow.

## HTTP and API client

- **API.** No new route. `BuildingCode.CITY_EXTENSION = 'city_extension'` is exported by the API client.
- **Responses.** `GET /city/:city_id/building` lists it like any building, with its next level cost and requirement. `GET /city/:city_id` `maximum_building_levels` includes its levels.
- **Errors.** The existing ones only: `city:not-enough-resources`, requirement errors, `building:max-level-reached` at level 6.

## Web UI

| Place | Change |
| --- | --- |
| Building catalogue (`modules/building/`) | **Card.** A new family « Ville », shown first, holds only the Agrandissement card (`building/family.ts`, `BuildingFamilyLabels`). It shows the cost and the target level, plus the effect « Plafond : 200 → 250 niveaux ». It is never `capped`: `isLevelCappedBuilding` returns false for it, as for the Enceinte. |
| Building details | Effect line « Plafond de niveaux de la ville : 150 (niv. 0) → 200 (niv. 1) ». At level 6 « Niveau maximum atteint ». |
| Capped cards | **Hint.** The « Plafond de niveaux atteint » badge is unchanged. The level line of the details requirement block (`modules/requirement/index.tsx`) adds a link « Agrandir la ville » to the Agrandissement details while the cap is reached. |
| City dashboard header (`city/dashboard/index.tsx`) | « Niveaux de bâtiments 180 / 200 » now reads the new cap. |
| Translations (`building/translations.ts`) | **Text.** Name « Agrandissement », a short French description of the city pushing back its edges, and the effect text above. |
| Image | `buildingImageSrc` gets an image for `city_extension`; placeholder art is acceptable for the first push. |

## Constants

| Constant | Value |
| --- | --- |
| `MAIN_CITY_CELL_BUILDING_COUNT` (`core/city/constant`) | 150 (was 100) |
| `CITY_EXTENSION_LEVELS_PER_LEVEL` (`core/city/constant`) | 50 |
| `CITY_EXTENSION_MAX_LEVEL` (`core/city/constant`, in `BUILDING_MAX_LEVEL`) | 6 |
| `building_costs[city_extension]` | plastic and mushroom `{ base: 5_000_000, multiplier: 3 }`, no plasma; duration `{ base: 43_200, multiplier: 2 }` |
| `BuildingRequirement[city_extension]` | Architecture 8 |
| `building_order[city_extension]` | Before the other buildings |

## Persistence and migration

- **Migration** `00045_city_extension`.
  - `up` inserts a level-0 `city_extension` row for every city that has none, like `00017_water` did for the water purifier.
  - `down` deletes the `city_extension` rows and the `building_upgrade_queue` rows that name it.
  - No new column. `building.code` is free text, so it needs no enum change.
- **No boot data step.**

**Existing data**:
- **Every city gains 50 room at once.** The city at 100 / 100 shows « 100 / 150 » after the deploy, and its building cards leave the `capped` state.
- **Queues.** Rows skipped while the city was full stay skipped. Their owners queue them again.
- **In flight.** Upgrades, movements and jobs are untouched. The building finish job of a `city_extension` level is the usual building one.
- **System players.** Their room grows by 50 too. Their pacing targets are unchanged.

## Testing

| Area | Cases |
| --- | --- |
| Core | `getMaximumBuildingLevels(0..6)` = 150 … 450. The costs of levels 1 to 6 match the table. `isBelowMaxLevel(city_extension, 6)` is false. Requirement Architecture 8. Building value of level 1 = 10,000,000. |
| Start upgrade | An Agrandissement starts in a full city. A building does not start at 150 / 150, then starts after Agrandissement level 1. Level 7 is refused with `building:max-level-reached`. A queue row skipped for space starts once the Agrandissement finishes ahead of it. |
| City read | `building_levels_used` leaves out the Enceinte, the Agrandissement and raised levels. `maximum_building_levels` follows the Agrandissement level. |
| Repository | `getTotalLevels` leaves out `city_extension` (integration). |
| Surélévation | Both paths refuse `city_extension`. |
| AI | `room` ignores pending Agrandissement and Enceinte levels. A full city whose pacing asks for more levels gets an Agrandissement step, or none when the requirement is not met. The level sums leave it out. |
| Migration | Up, down, up on a scratch copy: one row per city, existing rows untouched, down removes the rows and their queue rows. |
| Web | The family « Ville » comes first. The card is never `capped`. The details show the cap effect and level 6 as the maximum. The « Agrandir la ville » link shows on a capped building's details only when the cap is reached. The dashboard shows the new cap. |

## Out of scope

- Plasma or water in the cost.
- A different cap per terrain or per faction.
- Demolishing buildings to free levels.
- Outposts: they have no building level cap.

## Updates to other specs

| Spec | Change |
| --- | --- |
| [006](../006-city-lifecycle-gathering/spec.md) | The cap is `150 + 50 × Agrandissement level` (slice 074). |
| [007](../007-buildings-upgrade-queue/spec.md) | `city_extension` uses the upgrade queue and sits outside the cap, like `city_wall`. |
| [028](../028-command-center-shelter/spec.md), [050](../050-relics/spec.md) | Their « 100 levels » mentions become « the city's building level cap ». |
| [034](../034-rankings/spec.md) | The Agrandissement counts in the building value. |
| [043](../043-catalogue-card-grids/spec.md) | The family « Ville » and the Agrandissement card, never `capped`. |
| [056](../056-guilds/spec.md) | Surélévation refuses the Agrandissement. |

## Files (expected)

- **Server, core:**
  - `core/building/constant/code.ts`, `order.ts`, `energy.ts`, `max-level.ts`;
  - `core/city/constant/index.ts`, `core/city/service.ts`;
  - `core/pricing/constant/building.ts`, `core/requirement/constant/building.ts`;
  - `core/player/system/goal/generator.ts`.
- **Server, app:**
  - `app/service.ts`, `app/command/building/start-upgrade.ts`;
  - `app/command/guild/{params,board}.ts`;
  - `app/query/player/system/ai-state.ts`.
- **Server, adapter:**
  - `adapter/database/repository/{building,player-counter}.ts`;
  - migration `00045_city_extension.ts`.
- **Web:**
  - `modules/building/{layer,family,translations,image}.ts`;
  - `modules/requirement/index.tsx`, the building details;
  - `modules/city/dashboard/index.tsx`.
- **Specs and tests** for each, and the specs of the « Updates to other specs » table.

## Numbers confirmed on review

1. Base cap 150, +50 per level (owner's numbers).
2. Cost ×3 per level (owner's number), starting at 5,000,000 plastic and 5,000,000 mushroom.
3. Duration 12 h at level 1, ×2 per level (×3 would reach 2,916 h at level 6).
4. Maximum level 6 (cap 450), set by the stock column limit.
5. Requirement Architecture 8.
6. It counts in the building value, so in the rankings and the militia.
7. It uses the building upgrade queue, so it delays building upgrades while it builds.

## Implementation notes

**Built.**
- **Core.** `BuildingCode.CITY_EXTENSION`:
  - first in `building_order` (order 0);
  - priced `{ base: 5_000_000, multiplier: 3 }` (plastic and mushroom) and `{ base: 43_200, multiplier: 2 }` (duration);
  - Architecture 8, max level 6 in `BUILDING_MAX_LEVEL`, no energy, level 0 in new cities.
  - Constants: `MAIN_CITY_CELL_BUILDING_COUNT` = 150, `CITY_EXTENSION_LEVELS_PER_LEVEL` = 50, `CITY_EXTENSION_MAX_LEVEL` = 6.
  - Two small shared files, imported by the web through the API client:
    - `core/building/constant/level-cap.ts`: `isOutsideLevelCap` and `outsideLevelCapCodes` (the Enceinte and the Agrandissement);
    - `core/city/level-cap.ts`: `cityMaximumBuildingLevels`, which `CityService.getMaximumBuildingLevels(extension_level)` calls.
- **Server.**
  - `AppService.getCityMaximumBuildingLevels` reads the city's row through `building.list({ codes: [ city_extension ] })`. A missing row counts as level 0.
  - `getTotalLevels` leaves out both codes (`code not in (…)`).
  - `startBuildingUpgrade` skips the cap check for both (`isOutsideLevelCap`) and refuses level 7 with `building:max-level-reached`.
  - `app/query/city/get.ts` still subtracts raised levels.
  - `GET /city/:city_id/building/city_extension` returns `metadata: { max_level, current_maximum_building_levels, next_maximum_building_levels }`.
- **Surélévation.** Both paths answer `guild:invalid-params` for `city_extension`:
  - `params.ts` (`GuildServiceCode.RAISE`);
  - `raiseBuilding` in `board.ts`, which covers the own raise (`POST /guild/raise`) and board deliveries.
- **AI.**
  - `AiCity` gains `room` and `building_queue_slots`, computed by `cityBuildingCapacity` (`core/player/system/goal/city.ts`). Pending Enceinte and Agrandissement levels take no room. `building_slots` stays within the room.
  - The core economy goal queues a city's next Agrandissement level when all of these hold:
    - the city has no room;
    - the pacing still asks for building levels (`!ahead`);
    - `isChainItemStartable` holds (Architecture 8, below level 6);
    - no Agrandissement level is already running or queued.
  - That step (reason « agrandissement ») replaces the city's economy upgrade for the tick.
  - `pacingBuildingLevels` (`goal/pacing.ts`) leaves out the Agrandissement. It feeds:
    - the generator's `ahead`;
    - the human reference `building_levels` of `loadHumanRanking`;
    - the admin brain's `current.building_levels`.
- **API client.** Exports `isOutsideLevelCap`, `cityMaximumBuildingLevels`, `CITY_EXTENSION_MAX_LEVEL`, `CityExtensionBuilding` and `isCityExtensionBuilding`.
- **Web.**
  - The family « Ville » (first) with the Agrandissement card alone. Its line reads « Plafond : 200 → 250 niveaux ».
  - `isLevelCappedBuilding` uses `isOutsideLevelCap`.
  - The details line « Plafond de niveaux de la ville : 150 (niv. 0) → 200 (niv. 1) ». At level 6: « Niveau maximum atteint » and a disabled « Niveau maximum » button.
  - The requirement block of a capped building adds « Agrandir la ville » while the cap is reached.
  - Translations: « Agrandissement », a description, an effect. The Enceinte effect text now reads « Hors du plafond de niveaux de bâtiments de la ville ».
  - The dashboard already read `maximum_building_levels`.
- **Picture.**
  - `public/buildings/city_extension.webp` and `-256.webp` are a placeholder derived from the Enceinte picture (mirrored, hue-shifted, through `sharp`).
  - `scripts/art/manifest.mts` holds a brief for a proper picture later.

**Deviations.**
- **Pacing reference.** Section 1 names `adapter/database/repository/player-counter.ts` as the pacing reference sum.
  - That query is the objective backfill of `buildings_finished`, which must keep counting the Agrandissement (« Objectives » decision). It is unchanged.
  - The pacing reference sum is `loadHumanRanking` in `app/query/player/system/ai-state.ts`. It now leaves the Agrandissement out.
- **AI queue slots.** With room-capped `building_slots` alone, a full city could never place the Agrandissement step.
  - The planner now checks upgrades outside the cap (Enceinte and Agrandissement) against `building_queue_slots`. Every building step spends one of them.
  - A full AI city can therefore also place an Enceinte level, which it could not before.
- **Card at level 6.** The spec only states the details at the maximum. The card then shows « Plafond : 450 niveaux », with no cost and no badge.
- **Details metadata.** There is no new route, but the existing building read gains the `city_extension` metadata above, like the Reliquaire's.
- **AI and small warehouses.** When the next level's cost does not fit the warehouses, `upgradeStep` offers a warehouse level instead.
  - In a full city that step has no room, so the city waits.
  - A city near 150 levels has warehouses well above level 11.

**Migration.** `00045_city_extension`:
- `up` inserts a level-0 row for every city without one;
- `down` deletes the `building_upgrade_queue` rows naming the code, then the rows;
- no boot data step.

**Migration test.** Run on `eoneom_scratch074`, a copy of the local database migrated first to `00044_hot_indexes` (3 cities, 69 building rows), then dropped. The shared database was not modified.
- Timings, including the connection: up 82.5 ms, down 89.1 ms, up 77.9 ms.
- After `up`: 3 rows at level 0, one per city. An md5 over the other building rows was unchanged.
- After `down`: no row left. A test queue row naming `city_extension` was removed; one naming `research_lab` stayed.
- A city that already had a level-2 row kept it and got no second one.

**Numbers.** Landing bundle 156.67 kB gzip (budget 200 kB).

## Réfectoire (slice 077)

The Réfectoire counts inside the Building level cap. See [`077`](../077-troop-upkeep/spec.md).

## Coupole antiradiations (slice 076)

The Coupole antiradiations counts in `building_levels_used` and is refused in a full city, like other buildings. See [`076`](../076-favourable-weather-and-seeding/spec.md).
