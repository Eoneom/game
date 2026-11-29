# Slice 060 — Terraforming: restoring the land under cities and outposts

**Status**: Planned.

## Summary

Since [`055`](../055-world-generation/spec.md), a cell's resource coefficients (plastic, mushroom, water, solar) come from its terrain and never change; they multiply city production ([`006`](../006-city-lifecycle-gathering/spec.md), [`015`](../015-resources-model/spec.md)) and outpost gathering ([`011`](../011-outposts/spec.md)). This slice lets players **restore the land**: raise a cell's coefficients, at a **very high cost paid largely in plasma**.

Cities and outposts do not work the same, so terraforming differs:

- **City — projects**: a new building, the **Station de terraformation**, unlocks four **project tracks**, one per resource. Each track offers **three repeatable projects** with a fixed gain and a fixed cost: the better tier improves faster but costs much more per point.
- **Outpost — improvements by convoy**: an outpost has no buildings. The player orders an **improvement** on the outpost; a **convoy carries the materials** from a city, and the work runs on site once it arrives. An outpost can improve only what it gathers, **plastic and mushroom**, with the same three repeatable tiers.

Improvements **belong to the cell**: an abandoned or captured settlement keeps them for the next owner, and an outpost turned into a city keeps them. They are **permanent** (no decay). The terrain itself never changes.

**Depends on**: [`006`](../006-city-lifecycle-gathering/spec.md), [`007`](../007-buildings-upgrade-queue/spec.md), [`010`](../010-troop-movement-combat/spec.md), [`011`](../011-outposts/spec.md), [`014`](../014-requirements-pricing/spec.md), [`015`](../015-resources-model/spec.md), [`026`](../026-plasma-economy/spec.md) (plasma), [`035`](../035-faction-exchange/spec.md) (water), [`044`](../044-world-map-revamp/spec.md) (map), [`055`](../055-world-generation/spec.md) (terrain coefficients, paths), [`057`](../057-game-shell/spec.md) (panels).

## Decisions (locked)

Outcome of an interview with the player (2026-11-29).

| Topic | Decision |
| --- | --- |
| City | **Projects per resource**: a new building unlocks one project track per resource. |
| Repeatable tiers | Each track (city or outpost) has **three projects that can be run any number of times** for a **fixed gain** at a **fixed cost**, all with the **same duration**; a better tier gives a bigger gain per run (faster improvement) at a much higher cost per point (player decision, 2026-11-29). |
| Outpost | **Improvements by convoy**: materials sent from a city improve the outpost cell, for **plastic and mushroom only** (what outposts gather; no water or plasma gathering on outposts, player decision 2026-11-29). No single specialty: both can be maxed. **Same costs, gains and durations as cities** (no cheaper route through an outpost that is later settled). |
| Ownership | **Belongs to the cell**: kept when the settlement is abandoned, captured, or turned from outpost into city. |
| Upkeep | **None**: improvements are permanent. |
| Cost | **Really costly, with plasma**: plasma is the main cost of every run, with large plastic and mushroom costs and long durations. |
| Cap | **No limit per improvement**: runs can be repeated until the effective coefficient reaches the **hard cap of 3.5** (player decision, 2026-11-29). |
| Terrain (default, not answered) | **Unchanged**: only coefficients rise; the map terrain stays as generated. |
| Map (default, not answered) | Improved cells get a **mark** and their improvements in the hover card. |

## Vocabulary (to add to `CONTEXT.md` on implementation)

| Term | Meaning |
| --- | --- |
| **Terraforming** (*terraformation*) | Permanently raising a cell's resource coefficients. |
| **Base coefficient** | The coefficient generated from the terrain (055). |
| **Improvement** (*aménagement*) | The bonus a cell carries for one resource, in steps; effective coefficient = `min(3.5, base + bonus)`. |
| **Project** (*chantier de terraformation*) | One run of a tier on a city track: fixed gain, fixed cost, fixed duration; repeatable. |
| **Tier** | One of the three projects of a track: « Petit chantier », « Chantier », « Grand chantier ». |
| **Outpost improvement** | The single improvement type an outpost works on, delivered by convoy. |

## 1. Rules common to cities and outposts

- Four resources: **plastic, mushroom, water, solar**. Plasma stays at 1 (026, 055).
- There is **no limit on the bonus** itself: projects can be repeated at the same cost. The **effective coefficient never exceeds 3.5** (hard cap), whatever the source (city projects and outpost improvements add up on the cell); a run that would pass it adds only what is left to reach 3.5 (its cost is unchanged), and further runs are refused (`terraform:cap-reached`).
- Improvements are stored **on the cell**, not on the settlement. When a city or outpost is abandoned, captured or destroyed, the cell keeps them; the next settlement on it benefits. An outpost settled into a city (011) keeps its cell's improvements.
- Every consumer of cell coefficients uses the **effective** value: city production and energy (solar), outpost gathering, the production breakdown, the « Bonus de terrain » overlay, the exploration data, the AI cell scoring (016, 058) and site placement rules (049) — so no consumer needs changing beyond reading the cell.
- Improvements are **visible to anyone who has explored the cell** (like coefficients, 005).

## 2. City — projects

### Station de terraformation (new building, `terraforming_station`)

| Field | Value |
| --- | --- |
| Family | Spécial (043) |
| Max level | 10 |
| Note | Terrain coefficients from 055 lie in [0.5, 2.0]; terraforming may lift them up to 3.5. |
| Requirements | `central_inductor` 5 (plasma production) and `architecture` 6 |
| Cost | Building pricing (014) with a high base: level 1 = 30 000 plastic, 30 000 mushroom, 8 000 plasma; × 1.8 per level |
| Effect | Unlocks project tiers: « Petit chantier » at station level **1**, « Chantier » at **4**, « Grand chantier » at **8**. Station levels above 8 shorten every project by **5 % per level** (−10 % at level 10). |

### Project tracks

| Track (code) | Resource | FR name | Flavour |
| --- | --- | --- | --- |
| `soil` | mushroom | Régénération des sols | Compost, mycelium and shade nets bring the dead soil back. |
| `aquifer` | water | Recharge de la nappe | Infiltration basins and old wells refill the water table. |
| `deep_salvage` | plastic | Fouilles profondes | Shafts into the buried layers of the old city. |
| `mirrors` | solar | Champs de miroirs | Recovered panels and mirrors around the city. |

- Each track has **three tiers**. A tier can be run **any number of times**; each run gives a **fixed gain** at a **fixed cost**, and every tier takes the **same duration**: **24 h** (scaled by `GAME_TIME_SCALE`).
- **One project at a time per city** (its own queue, independent of building, research and recruitment queues). Cancelling refunds 80 % of the cost.
- Cost per run (all tracks), plus **water** for `aquifer` (half the plasma amount):

| Tier (code) | FR name | Gain per run | Plastic | Mushroom | Plasma | Plasma per +0.1 | Station level |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `small` | Petit chantier | +0.05 | 30 000 | 30 000 | 15 000 | 30 000 | 1 |
| `standard` | Chantier | +0.10 | 120 000 | 120 000 | 60 000 | 60 000 | 4 |
| `large` | Grand chantier | +0.20 | 480 000 | 480 000 | 240 000 | 120 000 | 8 |

A better tier improves the cell twice as fast as the one below, for twice the cost per point. Raising a cell from 0.5 to 3.5 takes **60 small runs** (about 2 months, 0.9 million plasma) or **15 large runs** (about 15 days, 3.6 million plasma).

### City UI

The building's detail panel (057) lists the four tracks with the cell's current base coefficient and bonus; for each track the three tiers with their effect (« Champignon ×0,57 → ×0,67 »), cost, duration and station requirement, and « Lancer » on each tier. The running project shows a countdown in the city dashboard (042) and the HUD worksite badges.

## 3. Outpost — improvements by convoy

### Choosing the improvement

On a permanent outpost (011), the outpost panel offers the two improvement types of what outposts gather; either can be run at any time, so both can be raised to the cap. Water and solar are **city-only** tracks: outposts do not gather them, and plasma is never terraformed (its coefficient stays 1, 026 / 055).

| Type (code) | Resource | FR name |
| --- | --- | --- |
| `mycelium_beds` | mushroom | Lits de mycélium |
| `deep_drill` | plastic | Foreuse profonde |

- The same **three repeatable tiers** as cities, each with a fixed gain and cost and the same work time ([table below](#the-convoy)).
- One improvement order at a time per outpost.

### The convoy

1. The player picks the **source city** and confirms: the run's materials (plastic, mushroom, plasma) are taken from that city and loaded on **carriers** from its garrison (enough capacity is required, `terraform:not-enough-carriers`).
2. A **`terraform` movement** travels along the path (055) to the outpost; it can be intercepted like a transport (its cargo is loot for the attacker; the order is cancelled).
3. On arrival the materials are spent, the **work starts** on site and the carriers return home.
4. When the work ends, the cell's improvement rises by the tier's gain (`terraform:finished` event, report).

| Tier (code) | FR name | Gain per run | Plastic | Mushroom | Plasma | Unlocked by the source city's station level |
| --- | --- | --- | --- | --- | --- | --- |
| `small` | Petit aménagement | +0.05 | 30 000 | 30 000 | 15 000 | 1 |
| `standard` | Aménagement | +0.10 | 120 000 | 120 000 | 60 000 | 4 |
| `large` | Grand aménagement | +0.20 | 480 000 | 480 000 | 240 000 | 8 |

**Costs, gains and duration are the same as in cities** (player decision, 2026-11-29): otherwise terraforming an outpost and settling it into a city would be a cheaper route than terraforming a city. Every tier takes **24 h** of work on site (scaled), like city projects; station levels 9–10 of the source city shorten it the same way. Outposts differ by logistics and risk, not price: each run needs a convoy that can be intercepted and looted, only plastic and mushroom can be improved, and an outpost is more exposed than a city. The carried weight follows the transport weights (035), so the large tier needs many carriers; one convoy carries one run.

- A battle lost on the outpost during the work **pauses** it; capture or abandon of the outpost cancels it (materials lost). The cell keeps the bonus of finished runs.
- A **Bâtisseurs** engineer ([`056`](../056-guilds/spec.md)) sent with the convoy halves the work time (assumption 6).

### Outpost UI

The outpost panel shows, for plastic and mushroom, the cell's base and improved coefficient, the three tiers with cost and effect (greyed when the chosen source city's station is too low), and « Envoyer le convoi » (source city, carriers needed, travel time). The convoy appears in movements (045) with its own action label « Aménagement ».

## 4. Map and information

- **Hover card and cell detail** (044): « Aménagé : Champignon +0,2, Eau +0,3 » with the effective coefficients.
- **Map mark**: a small leaf-and-gear mark on improved cells the viewer has explored, drawn in the scene layer (keeps the 4-layer budget, commit 82bd028).
- **Exploration data** (`GET /world/exploration`) returns effective coefficients plus the improvement per resource.
- The 044 « Bonus de terrain » overlay scale gains two bins above ×1,7: **×2,0 – ×2,75** and **≥ ×2,75**.
- **Spy reports** (030) of a city or outpost show the cell's improvements.

## 5. API

| Method | Path | Notes |
| --- | --- | --- |
| `GET` | `/city/:city_id/terraform` | Tracks with the cell bonus, the three tiers (gain, cost, duration, station requirement), running project. |
| `POST` | `/city/:city_id/terraform` | `{ track, tier }`. Errors: `terraform:station-level`, `terraform:busy`, `terraform:cap-reached`, `city:not-enough-resources`. |
| `DELETE` | `/city/:city_id/terraform` | Cancels the running project (80 % refund). |
| `GET` | `/outpost/:outpost_id/terraform` | Plastic and mushroom bonuses, the three tiers, running order. |
| `POST` | `/outpost/:outpost_id/terraform` | `{ type, tier, city_id }` (`type` is `deep_drill` or `mycelium_beds`). Errors: `terraform:invalid-type`, `terraform:station-level` (source city), `terraform:busy`, `terraform:not-enough-carriers`, `terraform:cap-reached`, `terraform:outpost-temporary`. |

WebSocket: `terraform:started`, `terraform:finished` (city and outpost). Reports: `terraform` (finished, convoy intercepted, work cancelled).

## 6. Persistence

Migration (next free number):

- `cell_improvement` (`cell_id`, `resource`, `bonus` numeric(3,2), `updated_at`), unique (`cell_id`, `resource`).
- `terraform_project` (`id`, `city_id`, `track`, `tier`, `started_at`, `finish_at`) for running city projects; `terraform_work` (`id`, `outpost_id`, `type`, `tier`, `movement_id`, `started_at`, `finish_at`, `status`).
- The cell repository returns cells with **effective** coefficients (base + improvement, capped at 3.5) and exposes the base and the bonus separately, so the many readers of `resource_coefficient` and `solar_coefficient` stay unchanged. The 044 terrain cache is not affected (coefficients are not in `/world/terrain`).
- Jobs: `terraform.project-finish`, `terraform.work-finish`.

## Testing

| Area | Tests |
| --- | --- |
| Cap | Bonuses add up across sources with no own limit; effective value never above 3.5; a run near the cap adds only what is left; refusal after. |
| Effective values | City production, energy, outpost gathering, breakdown, overlay and exploration all read the effective coefficient. |
| Ownership | Improvements survive abandon, capture and outpost-to-city settle; next owner benefits. |
| City projects | Station requirements; tier gates (1 / 4 / 8); a tier repeated keeps the same cost and gain; same 24 h duration for every tier, −5 % per station level above 8; one project per city; aquifer water; cancel refund. |
| Outpost | Only plastic and mushroom types, both can be run and maxed; water and solar refused; tier gated by the source city's station; costs, gains and 24 h work time identical to cities; carriers required by weight; interception loots the cargo and cancels; work starts on arrival; pause on lost battle; cancel on capture or abandon; Bâtisseurs engineer halves work time. |
| Map | Hover card text; mark on explored improved cells; spy report lines. |

## Out of scope

- Changing a cell's terrain type.
- Decay or upkeep.
- Terraforming cells with no settlement.
- Water or plasma gathering on outposts, and plasma terraforming (plasma stays 1 on every cell).
- AI use (to be added to [`058`](../058-smarter-ai-players/spec.md) when it is implemented).
- Bâtisseurs board service for terraforming (follow-up).

## Evidence index (expected paths)

| Area | Path |
| --- | --- |
| Domain | `apps/server/src/core/terraform/*` (tracks, tiers, costs, cap) |
| Commands / queries | `apps/server/src/app/command/terraform/*`, `apps/server/src/app/query/terraform/*` |
| Cell coefficients | `apps/server/src/adapter/database/repository/cell.ts` (effective values) |
| Web | `apps/web/src/modules/terraform/*`, building detail, outpost panel, map hover card and mark |

## Assumptions (confirm on review)

1. **No limit per improvement, hard cap 3.5** on the effective coefficient (player decision).
2. **Terrain never changes**; only coefficients (default).
3. **Map mark and hover card** for improved cells (default).
4. City: **three repeatable tiers** per track (+0.05 / +0.10 / +0.20 per run, 24 h each), unlocked at station levels **1 / 4 / 8**; levels 9–10 shorten projects by 5 % each; station needs inductor 5 and architecture 6.
5. Outpost: **plastic and mushroom only** (no single specialty), the same three repeatable tiers with **the same costs and 24 h duration as cities**, gated by the **source city's station level**; one run per `terraform` convoy, which can be intercepted.
6. A **Bâtisseurs** engineer in the convoy halves the work time.
7. Cost tables of §2 and §3: each tier doubles the cost per point of the tier below (plasma-heavy); durations scaled by `GAME_TIME_SCALE`.
8. Cancelling a city project refunds **80 %**; outpost materials are lost on cancel.
