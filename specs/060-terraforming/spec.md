# Slice 060 — Terraforming: restoring the land under cities and outposts

**Status**: Planned.

## Summary

Since [`055`](../055-world-generation/spec.md), a cell's resource coefficients (plastic, mushroom, water, solar) come from its terrain and never change; they multiply city production ([`006`](../006-city-lifecycle-gathering/spec.md), [`015`](../015-resources-model/spec.md)) and outpost gathering ([`011`](../011-outposts/spec.md)). This slice lets players **restore the land**: raise a cell's coefficients, at a **very high cost paid largely in plasma**.

Cities and outposts do not work the same, so terraforming differs:

- **City — projects**: a new building, the **Station de terraformation**, unlocks four long **project tracks**, one per resource. Each level permanently raises that coefficient of the city cell.
- **Outpost — improvements by convoy**: an outpost has no buildings. The player orders an **improvement** on the outpost; a **convoy carries the materials** from a city, and the work runs on site once it arrives. An outpost specialises in **one improvement**.

Improvements **belong to the cell**: an abandoned or captured settlement keeps them for the next owner, and an outpost turned into a city keeps them. They are **permanent** (no decay). The terrain itself never changes.

**Depends on**: [`006`](../006-city-lifecycle-gathering/spec.md), [`007`](../007-buildings-upgrade-queue/spec.md), [`010`](../010-troop-movement-combat/spec.md), [`011`](../011-outposts/spec.md), [`014`](../014-requirements-pricing/spec.md), [`015`](../015-resources-model/spec.md), [`026`](../026-plasma-economy/spec.md) (plasma), [`035`](../035-faction-exchange/spec.md) (water), [`044`](../044-world-map-revamp/spec.md) (map), [`055`](../055-world-generation/spec.md) (terrain coefficients, paths), [`057`](../057-game-shell/spec.md) (panels).

## Decisions (locked)

Outcome of an interview with the player (2026-11-29).

| Topic | Decision |
| --- | --- |
| City | **Projects per resource**: a new building unlocks one long project track per resource; each level raises that coefficient a step. |
| Outpost | **Improvements by convoy**: materials sent from a city build one improvement on the outpost, with a few levels. |
| Ownership | **Belongs to the cell**: kept when the settlement is abandoned, captured, or turned from outpost into city. |
| Upkeep | **None**: improvements are permanent. |
| Cost | **Really costly, with plasma**: plasma is the main cost of every level, with large plastic and mushroom costs and long durations. |
| Cap | **No limit per improvement**: levels go on, each dearer than the last, until the effective coefficient reaches the **hard cap of 3.5** (player decision, 2026-11-29). |
| Terrain (default, not answered) | **Unchanged**: only coefficients rise; the map terrain stays as generated. |
| Map (default, not answered) | Improved cells get a **mark** and their improvements in the hover card. |

## Vocabulary (to add to `CONTEXT.md` on implementation)

| Term | Meaning |
| --- | --- |
| **Terraforming** (*terraformation*) | Permanently raising a cell's resource coefficients. |
| **Base coefficient** | The coefficient generated from the terrain (055). |
| **Improvement** (*aménagement*) | The bonus a cell carries for one resource, in steps; effective coefficient = `min(3.5, base + bonus)`. |
| **Project** (*chantier de terraformation*) | A city's levelled work on one resource track. |
| **Outpost improvement** | The single improvement type an outpost works on, delivered by convoy. |

## 1. Rules common to cities and outposts

- Four resources: **plastic, mushroom, water, solar**. Plasma stays at 1 (026, 055).
- There is **no limit on the bonus** itself: levels continue with rising costs. The **effective coefficient never exceeds 3.5** (hard cap), whatever the source (city projects and outpost improvements add up on the cell); the last step is shortened to land exactly on 3.5, and further steps are refused (`terraform:cap-reached`).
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
| Effect | Unlocks project levels: project level _n_ needs station level **⌈n / 3⌉** (level 10 allows every level up to the cap) |

### Project tracks

| Track (code) | Resource | FR name | Flavour |
| --- | --- | --- | --- |
| `soil` | mushroom | Régénération des sols | Compost, mycelium and shade nets bring the dead soil back. |
| `aquifer` | water | Recharge de la nappe | Infiltration basins and old wells refill the water table. |
| `deep_salvage` | plastic | Fouilles profondes | Shafts into the buried layers of the old city. |
| `mirrors` | solar | Champs de miroirs | Recovered panels and mirrors around the city. |

- Levels are **unlimited** until the cap: each level adds **+0.1** to its resource. From the lowest base (0.5) a track reaches the 3.5 cap after 30 levels.
- **One project at a time per city** (its own queue, independent of building, research and recruitment queues). Cancelling refunds 80 % of the cost.
- Cost per level (all tracks), plus **water** for `aquifer` (half the plasma amount):

| Level | Plastic | Mushroom | Plasma | Duration (scale 1) |
| --- | --- | --- | --- | --- |
| 1 | 40 000 | 40 000 | 20 000 | 24 h |
| 5 | 133 000 | 133 000 | 66 000 | 38 h |
| 10 | 596 000 | 596 000 | 298 000 | 67 h |
| 15 | 2 671 000 | 2 671 000 | 1 336 000 | 117 h |
| 20 | 11 978 000 | 11 978 000 | 5 989 000 | 207 h |
| 25 | 53 712 000 | 53 712 000 | 26 856 000 | 14 days |

Level _n_ costs level 1 × **1.35^(n−1)** (rounded to the thousand); duration 24 h × **1.12^(n−1)**, at most **14 days** (scaled by `GAME_TIME_SCALE`). Raising a 0.5 cell to 3.5 (30 levels) costs about 464 million plasma in total: the last levels are a very long-term sink.

### City UI

The building's detail panel (057) lists the four tracks with the cell's current base coefficient, current bonus, the next level's effect (« Champignon ×0,57 → ×0,67 »), cost, duration and requirement, and « Lancer le chantier ». The running project shows a countdown in the city dashboard (042) and the HUD worksite badges.

## 3. Outpost — improvements by convoy

### Choosing the improvement

On a permanent outpost (011), the outpost panel offers four improvement types; the first order **fixes the outpost's specialty** (it can only level that type afterwards; changing needs the outpost to be abandoned and resettled — the existing levels stay on the cell).

| Type (code) | Resource | FR name |
| --- | --- | --- |
| `irrigation` | water | Irrigation |
| `mycelium_beds` | mushroom | Lits de mycélium |
| `deep_drill` | plastic | Foreuse profonde |
| `solar_array` | solar | Réseau solaire |

- Levels are **unlimited** until the cap: each level adds **+0.15**.
- One improvement order at a time per outpost.

### The convoy

1. The player picks the **source city** and confirms: the level's materials (plastic, mushroom, plasma, water for `irrigation`) are taken from that city and loaded on **carriers** from its garrison (enough capacity is required, `terraform:not-enough-carriers`).
2. A **`terraform` movement** travels along the path (055) to the outpost; it can be intercepted like a transport (its cargo is loot for the attacker; the order is cancelled).
3. On arrival the materials are spent, the **work starts** on site and the carriers return home.
4. When the work ends, the cell's improvement rises one level (`terraform:finished` event, report).

| Level | Plastic | Mushroom | Plasma | Work time (scale 1) |
| --- | --- | --- | --- | --- |
| 1 | 30 000 | 30 000 | 15 000 | 18 h |
| 5 | 133 000 | 133 000 | 66 000 | 28 h |
| 10 | 850 000 | 850 000 | 425 000 | 50 h |
| 15 | 5 448 000 | 5 448 000 | 2 724 000 | 88 h |
| 20 | 34 923 000 | 34 923 000 | 17 462 000 | 155 h |

Level _n_ costs level 1 × **1.45^(n−1)**; work time 18 h × **1.12^(n−1)**, at most **10 days**. From the lowest base a specialty reaches the cap after 20 levels.

`irrigation` adds water equal to half the plasma amount. The carried weight follows the transport weights (035), so higher levels need many carriers (and several convoys are not allowed: one convoy carries one level).

- A battle lost on the outpost during the work **pauses** it; capture or abandon of the outpost cancels it (materials lost). The cell keeps finished levels.
- A **Bâtisseurs** engineer ([`056`](../056-guilds/spec.md)) sent with the convoy halves the work time (assumption 6).

### Outpost UI

The outpost panel shows the specialty, level, the cell's base and improved coefficient, the next level's cost and effect, and « Envoyer le convoi » (source city, carriers needed, travel time). The convoy appears in movements (045) with its own action label « Aménagement ».

## 4. Map and information

- **Hover card and cell detail** (044): « Aménagé : Champignon +0,2, Eau +0,3 » with the effective coefficients.
- **Map mark**: a small leaf-and-gear mark on improved cells the viewer has explored, drawn in the scene layer (keeps the 4-layer budget, commit 82bd028).
- **Exploration data** (`GET /world/exploration`) returns effective coefficients plus the improvement per resource.
- The 044 « Bonus de terrain » overlay scale gains two bins above ×1,7: **×2,0 – ×2,75** and **≥ ×2,75**.
- **Spy reports** (030) of a city or outpost show the cell's improvements.

## 5. API

| Method | Path | Notes |
| --- | --- | --- |
| `GET` | `/city/:city_id/terraform` | Tracks with level, next cost, duration, requirement, running project. |
| `POST` | `/city/:city_id/terraform` | `{ track }`. Errors: `terraform:station-level`, `terraform:busy`, `terraform:cap-reached`, `city:not-enough-resources`. |
| `DELETE` | `/city/:city_id/terraform` | Cancels the running project (80 % refund). |
| `GET` | `/outpost/:outpost_id/terraform` | Specialty, level, next cost and work time, running order. |
| `POST` | `/outpost/:outpost_id/terraform` | `{ type, city_id }` (type only on the first order). Errors: `terraform:specialty-fixed`, `terraform:busy`, `terraform:not-enough-carriers`, `terraform:cap-reached`, `terraform:outpost-temporary`. |

WebSocket: `terraform:started`, `terraform:finished` (city and outpost). Reports: `terraform` (finished, convoy intercepted, work cancelled).

## 6. Persistence

Migration (next free number):

- `cell_improvement` (`cell_id`, `resource`, `bonus` numeric(3,2), `updated_at`), unique (`cell_id`, `resource`).
- `terraform_project` (`id`, `city_id`, `track`, `level`, `started_at`, `finish_at`) for running city projects; `outpost.terraform_specialty` (text, nullable); `terraform_work` (`id`, `outpost_id`, `level`, `movement_id`, `started_at`, `finish_at`, `status`).
- The cell repository returns cells with **effective** coefficients (base + improvement, capped at 3.5) and exposes the base and the bonus separately, so the many readers of `resource_coefficient` and `solar_coefficient` stay unchanged. The 044 terrain cache is not affected (coefficients are not in `/world/terrain`).
- Jobs: `terraform.project-finish`, `terraform.work-finish`.

## Testing

| Area | Tests |
| --- | --- |
| Cap | Bonuses add up across sources with no own limit; effective value never above 3.5; last step shortened to land on 3.5; refusal after. |
| Effective values | City production, energy, outpost gathering, breakdown, overlay and exploration all read the effective coefficient. |
| Ownership | Improvements survive abandon, capture and outpost-to-city settle; next owner benefits. |
| City projects | Station requirements and level gate (⌈n / 3⌉); cost and duration formulas, 14-day duration cap; one project per city; costs and durations per level; aquifer water; cancel refund. |
| Outpost | Specialty fixed by the first order; carriers required by weight; interception loots the cargo and cancels; work starts on arrival; pause on lost battle; cancel on capture or abandon; Bâtisseurs engineer halves work time. |
| Map | Hover card text; mark on explored improved cells; spy report lines. |

## Out of scope

- Changing a cell's terrain type.
- Decay or upkeep.
- Terraforming cells with no settlement.
- AI use (to be added to [`058`](../058-smarter-ai-players/spec.md) when it is implemented).
- Bâtisseurs board service for terraforming (follow-up).

## Evidence index (expected paths)

| Area | Path |
| --- | --- |
| Domain | `apps/server/src/core/terraform/*` (tracks, levels, costs, cap) |
| Commands / queries | `apps/server/src/app/command/terraform/*`, `apps/server/src/app/query/terraform/*` |
| Cell coefficients | `apps/server/src/adapter/database/repository/cell.ts` (effective values) |
| Web | `apps/web/src/modules/terraform/*`, building detail, outpost panel, map hover card and mark |

## Assumptions (confirm on review)

1. **No limit per improvement, hard cap 3.5** on the effective coefficient (player decision).
2. **Terrain never changes**; only coefficients (default).
3. **Map mark and hover card** for improved cells (default).
4. City: **unlimited levels × +0.1** per track, project level _n_ needs station level **⌈n / 3⌉**; station needs inductor 5 and architecture 6.
5. Outpost: **one specialty**, **unlimited levels × +0.15**, one level per `terraform` convoy, which can be intercepted.
6. A **Bâtisseurs** engineer in the convoy halves the work time.
7. Cost formulas of §2 and §3 (plasma-heavy, × 1.35 city / × 1.45 outpost per level; durations × 1.12, capped at 14 / 10 days), scaled by `GAME_TIME_SCALE`.
8. Cancelling a city project refunds **80 %**; outpost materials are lost on cancel.
