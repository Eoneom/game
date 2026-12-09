# Slice 055 — World generation: a warmed continent

**Status**: Implemented (2026-11-28).

**Index**: World generation: a warmed continent

## Summary

Replace today's 100 × 100 grid, whose three cell types (forest, ruins, lake) are only a by-product of two noise maps, with a **generated 400 × 400 continent** that looks like real land after decades of global warming: **mountains, hills, rivers, lakes, the last forests, swamps, deserts, scorched plains, drowned coasts and the ruins of our own era** (megacities, highways, dams, data centre fields).

Terrain stops being decoration. It drives **resource bonuses**, **movement** (troops follow a real path around obstacles), **where cities and outposts may stand**, and **combat** (defenders gain on high ground and in forests, lose in the open and in flooded land).

The game is still in development: the slice **regenerates the whole world** and resets game state; nothing is migrated from the current map.

## Decisions (locked)

Outcome of an interview with the player (2026-11-28).

| Topic | Decision |
| --- | --- |
| Gameplay effects | **All four**: resources, movement speed, settling rules, combat. |
| Landscapes | Classic relief (hills, mountains, lakes, rivers, plains), **forests rare** (« hard to live in because of the warming »), **drowned coasts**, **heat scars** (deserts, dunes, scorched plains, dried riverbeds, salt flats, dead forests), **ruins of our era** placed where real cities would be. |
| Live world | **Regenerate everything** (still in full development); no migration of the current map. |
| Shape and size | **One continent**, sea at its edges, **400 × 400 cells**. |
| Climate | **Patchy**: hot and cool zones scattered by altitude, sea proximity and rain shadow; no north/south split. |
| Movement | **Real path**: the server computes the fastest route around impassable cells; the map draws the route; time follows it. |
| Travel time | **Faster per cell**: a typical trip lasts about as long as on today's map. |
| Mushroom | From **swamps and drowned land**, the **rare last forests (very rich)** and **underground ruins**. |
| Spawns | **Anywhere livable** (random settleable cell, spacing rules as today). |
| Rendering | **Shaded relief now** (colour per terrain, hillshade from altitude, rivers and roads as lines); **drawn tiles later** with art and image generation ([`047`](../047-original-artwork/spec.md)). |
| Living map | **Not in this slice**: the world is generated once and stays fixed. |

## Vocabulary (in `CONTEXT.md`)

| Term | Meaning |
| --- | --- |
| **Terrain** (`terrain`) | The landscape of a cell, one of the ids in [§2](#2-terrains). Replaces `CellType`. |
| **Altitude** (`altitude`) | 0–255 height of a cell; sea level of the old world is 64, today's sea level is 72 (the risen sea). |
| **Feature** (`features`) | Bit flags drawn over the terrain: river, dry riverbed, road, bridge, dam, underground. |
| **Livable** | A cell where a city may be founded ([§5](#5-settling)). |
| **Path** | The ordered list of cells a movement crosses, computed by the server ([§4](#4-movement)). |
| **World seed** | The integer that makes a generation reproducible. |

## 1. Size, coordinates and distance

| Constant | Today | New |
| --- | --- | --- |
| `WORLD_SIZE` (server `core/world/constant/size.ts`, `packages/api-client`) | 100 | **400** (coordinates `1..400`) |
| Distance unit per orthogonal step (`WorldService.getDistance`) | 10 000 | **2 500** (× 4 faster per cell, so a trip 4 × longer in cells lasts as long as today) |
| Diagonal step | not allowed (Manhattan) | **allowed**, cost × 1.414 ([§4](#4-movement)) |
| `MAX_MARKER_VIEWPORT_SIDE` | 100 | 400 (minimap asks for the whole world) |
| `MAX_VIEWPORT_SIDE` (`/world/cells`) | 20 | 20, unchanged |

Every hard-coded `1..100` check (web « Aller à », send wizard coordinates, admin tools, site placement, 053 regions) reads `WORLD_SIZE` instead. The 053 environmental region radius (5–8 today) and the 049 site density scale with land area ([§9](#9-impact-on-existing-slices)).

## 2. Terrains

`CellType` (`forest`, `ruins`, `lake`) is replaced by `Terrain`. French labels are shown on the map hover card, the cell menu, the legend and reports.

| Id | FR label | Group | Description |
| --- | --- | --- | --- |
| `sea` | Mer | water | Open sea around the continent. Impassable. |
| `drowned_city` | Ville engloutie | water | Old coastal city under the risen sea: towers sticking out of shallow water. |
| `lake` | Lac | water | Inland lake or reservoir. Impassable. |
| `marsh` | Marais | wet | Swamps, deltas, flooded lowland. |
| `plain` | Plaine | open | Dry grassland and old farmland, the ordinary livable land. |
| `scrub` | Maquis | open | Thorny, heat-resistant bush. |
| `scorched_plain` | Plaine brûlée | heat | Land burned by repeated fires and heatwaves. |
| `desert` | Désert | heat | Rocky or sandy desert. |
| `dunes` | Dunes | heat | Moving sand seas. |
| `salt_flat` | Salines | heat | Dried lake beds crusted with salt. |
| `forest` | Dernière forêt | wood | The rare surviving forests, on cool high ground and in wet valleys. |
| `dead_forest` | Forêt morte | wood | Standing dead trees, killed by heat and drought. |
| `hills` | Collines | relief | Rolling high ground. |
| `mountain` | Montagne | relief | Steep ranges; passable but slow. |
| `peak` | Sommet | relief | Summits and cliffs. Impassable. |
| `ruins` | Ruines | human | Ruined town or suburb of our era. |
| `megacity` | Mégapole en ruine | human | Ruined city core: towers, metro, highways. |
| `datacenter` | Champ de serveurs | human | Rows of data-centre halls and cooling towers of the old AI industry. |

### Features (bit flags on any terrain)

| Flag | FR | Placed by | Effect |
| --- | --- | --- | --- |
| `river` | Rivière | river tracing ([§3](#3-generation-pipeline)) | Crossing costs more unless a `bridge` or `road` is on the cell; water bonus. |
| `dry_riverbed` | Lit asséché | river tracing in hot zones | A river that dried out: an easy corridor, no water bonus. |
| `road` | Ancienne route | human layer | Old highway: fastest movement. |
| `bridge` | Pont | road × river | Cancels the river crossing cost. |
| `dam` | Barrage | human layer, on rivers below a reservoir lake | Crossable like a bridge; a landmark for sites. |
| `underground` | Souterrains | human layer, under `ruins` and `megacity` | Tunnels and basements: extra mushroom. |

## 3. Generation pipeline

Pure and deterministic: `WorldGenerator.generate({ seed, size })` in `core/world/generation/` returns typed arrays (terrain, altitude, features, coefficients). Same seed and generator version → same world. Each step is its own module with unit tests.

1. **Height**: fractal noise (several octaves) multiplied by a **continent mask** that falls to sea towards the edges (irregular coast, bays, peninsulas; no straight border). Ridged noise adds **mountain ranges**. Altitude normalised to 0–255.
2. **Erosion pass** (light): a few smoothing and thermal-erosion iterations so valleys and slopes look natural.
3. **Old coastline and risen sea**: cells below 64 are sea in the old world; cells from 64 to 72 are **now flooded**. Flooded cells that the human layer marks as urban become `drowned_city`, the rest `marsh` or shallow `sea`.
4. **Depressions and lakes**: pits are filled (priority flood); filled basins above a minimum size become `lake`.
5. **Rivers**: flow direction downhill, flow accumulation; cells above an accumulation threshold get `river`, from springs on high ground to the sea or a lake. Rivers widen into `marsh` deltas at the coast.
6. **Temperature (patchy)**: low-frequency noise, minus a lapse with altitude (high ground is cooler), plus a cooling term near the sea and lakes. No latitude term.
7. **Moisture**: noise, plus distance to sea, lakes and rivers, minus a **rain shadow** on the lee side of mountain ranges (prevailing wind direction picked from the seed).
8. **Dry rivers**: river cells in hot and dry zones become `dry_riverbed`; their lakes may become `salt_flat`.
9. **Biome classification**: a table over (altitude, temperature, moisture) gives the natural terrain: `peak` / `mountain` / `hills` by altitude and slope, then `forest` only where it is **cool and wet** (target ≤ 4 % of land), `dead_forest` where it is warm and once wooded, `marsh` in wet lowland, `scrub` / `plain` in the middle, `scorched_plain` / `desert` / `dunes` where hot and dry.
10. **Human layer (ruins of our era)**: score cells for « where a city would have been » (river mouths, confluences, coasts, flat fertile plain near water). Place a few **megacities** (with a ring of `ruins` suburbs and `underground`), then towns (`ruins`), then **roads** linking them along the cheapest terrain path (with `bridge` where they cross rivers), **dams** at narrow valleys below reservoirs, and **datacenter** fields on flat land near rivers and roads (they needed water to cool).
11. **Connectivity**: every passable land cell must reach every other; land pockets that cannot are turned to `peak` or connected by lowering a pass. Small islands become `drowned_city` or `sea`.
12. **Coefficients** ([§6](#6-resources)) from terrain, features and a small noise, kept within today's [0.5, 2.0] range.

### Target proportions (checked by tests over 20 seeds, tolerance ± 5 points)

| Share | Target |
| --- | --- |
| Water (`sea`, `lake`, `drowned_city`) of all cells | 30 % |
| `forest` of land | ≤ 4 % |
| Heat group (`scorched_plain`, `desert`, `dunes`, `salt_flat`) of land | 25 % |
| Relief group (`hills`, `mountain`, `peak`) of land | 20 % (peaks ≤ 3 %) |
| Human group (`ruins`, `megacity`, `datacenter`) of land | 8 % |
| `marsh` of land | 6 % |
| Livable cells ([§5](#5-settling)) | ≥ 55 % of land |
| Rivers reaching the sea | ≥ 6 |

### Configuration

| Env | Default | Meaning |
| --- | --- | --- |
| `WORLD_SEED` | random at first boot | Seed used when the world table is empty. |

The seed, size and `generator_version` are stored ([§10](#10-persistence)). A developer script `yarn workspace @eoneom/server world:preview --seed <n> --out <file.png>` renders a generation to a PNG with its proportions printed, to tune the generator without starting the game.

## 4. Movement

Troops follow the **fastest path** computed by the server at creation. Durations stay fixed once a movement starts.

### Step cost

`step_cost = base_step × terrain_cost(destination cell) × river_cost × diagonal`

- `base_step` = 2 500 ([§1](#1-size-coordinates-and-distance)); `diagonal` = 1.414 for diagonal steps. A diagonal step is not allowed when both orthogonal neighbours are impassable (no corner cutting).
- `river_cost` = 2 when the destination has `river` and neither `bridge`, `dam` nor `road`; otherwise 1.

| Terrain or feature | Cost |
| --- | --- |
| any cell with `road` | 0.5 |
| `dry_riverbed` (without road) | 0.8 |
| `plain`, `salt_flat` | 1 |
| `scrub`, `scorched_plain` | 1.1 |
| `ruins` | 1.25 |
| `desert`, `hills`, `dead_forest` | 1.5 |
| `megacity` | 1.75 |
| `dunes`, `forest` | 2 |
| `marsh` | 2.5 |
| `mountain`, `drowned_city` | 3 |
| `sea`, `lake`, `peak` | impassable (except as the destination of nothing) |

### Path and duration

- **A\*** over the 8-neighbour grid with the cheapest-terrain heuristic (octile distance × `base_step` × 0.5). The terrain lives in memory (`WorldCellCache`), so a search needs no database read.
- The movement **distance** becomes the path's summed cost; `TroopService` keeps computing `duration = distance / slowest_speed` (scaled by `GAME_TIME_SCALE`), so speeds, the 039 logistics bonus and the 050 relic multipliers apply unchanged.
- The path is stored on the movement (compressed list of cells) and returned by `GET /troop/movement` and the estimate endpoint, so the map draws it and spies (030) see the route.
- No path to the destination → `movement:unreachable` (the destination is impassable or cut off).
- Same rule for every travelling thing: attacks, reinforcements and returns, explores and expeditions (049), base and settle movements, wreckage pickup (048), exchange convoys (035), relic transfers (050), system-player movements (016, 025) and horde waves (053).

### Performance budget

A\* on the full 400 × 400 grid: p95 < 30 ms on the dev machine. If missed, the implementation may add a coarse pre-computed graph (regions and passes) and refine locally; the observable result must stay « fastest path ».

## 5. Settling

| Rule | Cities | Outposts and temporary camps (011) |
| --- | --- | --- |
| Forbidden terrains | `sea`, `lake`, `peak`, `mountain`, `drowned_city` | `sea`, `lake`, `peak` |
| Livable cell (spawn and settle) | any terrain not forbidden for cities | — |

- Settling on a forbidden terrain fails with `city:terrain-not-livable` / `outpost:terrain-not-allowed`; the cell menu greys out the action with the reason.
- **Spawn** (`AppService.selectCityFirstCell`): a random **livable** cell with no city, keeping today's spacing rules. System players (016, 025) use the same rule.
- Sites of interest (049) may stand on any passable cell; their placement rules map to the new terrains ([§9](#9-impact-on-existing-slices)).

## 6. Resources

The terrain sets the cell's coefficients (`resource_coefficient` for plastic, mushroom, water; `solar_coefficient`). A small seeded noise (± 0.1) varies cells of the same terrain. Values are clamped to [0.5, 2.0]; plasma stays at 1 (the plasma economy of 026 is building-driven).

| Terrain | Plastic | Mushroom | Water | Solar |
| --- | --- | --- | --- | --- |
| `plain` | 1.0 | 1.0 | 1.0 | 1.2 |
| `scrub` | 0.9 | 0.9 | 0.8 | 1.3 |
| `scorched_plain` | 0.9 | 0.6 | 0.6 | 1.6 |
| `desert` | 0.8 | 0.5 | 0.5 | 1.9 |
| `dunes` | 0.6 | 0.5 | 0.5 | 2.0 |
| `salt_flat` | 0.7 | 0.5 | 0.6 | 2.0 |
| `forest` | 0.8 | **2.0** | 1.4 | 0.6 |
| `dead_forest` | 0.9 | 1.1 | 0.8 | 1.1 |
| `marsh` | 0.8 | 1.7 | 1.6 | 0.8 |
| `hills` | 1.0 | 0.9 | 1.0 | 1.4 |
| `mountain` | 1.1 | 0.7 | 1.2 | 1.5 |
| `ruins` | 1.6 | 1.0 | 0.9 | 1.0 |
| `megacity` | **2.0** | 1.1 | 0.9 | 0.9 |
| `datacenter` | 1.8 | 0.6 | 1.0 | 1.3 |
| `drowned_city` | 1.7 | 1.5 | 1.5 | 0.8 |

Feature modifiers (added, then clamped): `river` water + 0.4, mushroom + 0.1; next to a `lake` or `sea` cell water + 0.2; `underground` mushroom + 0.5; `road` plastic + 0.1.

The 044 « Bonus de terrain » overlay keeps its bins and gains « Eau » and « Solaire » metrics.

## 7. Combat

The terrain of the **battle cell** changes the **defender's troop defense** (city defenses from 029 are not affected; they are already built for their ground).

| Terrain | Defender defense |
| --- | --- |
| `mountain` | × 1.25 |
| `hills`, `forest` | × 1.15 |
| `megacity` | × 1.10 |
| `ruins`, `dead_forest` | × 1.05 |
| `plain`, `scrub`, `scorched_plain`, `desert`, `dunes`, `salt_flat`, `datacenter` | × 0.95 |
| `marsh` | × 0.95 |
| `drowned_city` | × 0.90 |

- Applied in `CombatService` as one multiplier next to the existing faction and technology bonuses; it applies to every battle on a cell (PvP 024, system attacks 016/025, site guardians 049, relic guardians 050, horde waves 053).
- Battle reports show « Terrain : Collines (défense ×1,15) ». The combat simulator (021) gains a terrain select.

## 8. Map (web)

### Terrain data

`GET /world/terrain` (044) changes shape; it stays one download, cached by the world seed:

```ts
interface WorldTerrainResponse {
  size: number            // 400
  seed: number
  generator_version: number
  terrain: string         // base64 of Uint8Array(size²), terrain index per cell (row-major, y then x)
  altitude: string        // base64 of Uint8Array(size²)
  features: string        // base64 of Uint8Array(size²), bit flags
  terrain_ids: Terrain[]  // index → id
}
```

Served gzip-compressed with `Cache-Control: public, max-age=31536000, immutable` and an ETag on `seed:generator_version`. Raw size 480 kB, expected under 150 kB compressed.

### Rendering (shaded relief)

- One base colour per terrain (muted, in the existing dark palette; water and heat groups clearly apart), multiplied by a **hillshade** computed in the browser from altitude (light from the north-west). Mountains and hills read at a glance.
- **Rivers** and **roads** drawn as lines through cell centres where the feature continues to a neighbour; bridges and dams as small marks. Line width scales with zoom.
- The terrain layer pre-renders the whole world once into an offscreen canvas (400 × 400 px, one pixel per cell, plus a hillshade pass) and draws the visible part scaled; lines are drawn on top at the current zoom. The minimap reuses the same canvas.
- **Zoom**: the six 044 levels stay; two farther levels are added (about 81 and 161 rows) where markers show as dots without labels, so the whole region around the player fits on screen.
- Hover card: terrain label, altitude band (« Basse », « Moyenne », « Haute »), features, and the coefficients when explored. Legend lists the terrains and features.
- Send wizard and movement details: the planned **path is drawn** on the map; the estimate shows the duration and « Itinéraire : 34 cases, dont 12 de route ».

### Later (047 follow-up)

Drawn tiles per terrain, generated and touched up, replace the flat colours; the hillshade stays as a shading pass. The terrain index list is the contract for the art.

## 9. Impact on existing slices

| Slice | Change |
| --- | --- |
| [005](../005-world-grid-visibility/spec.md) | `WORLD_SIZE` 400; `CellType` → `Terrain` + altitude + features; generation by `WorldGenerator`. |
| [010](../010-troop-movement-combat/spec.md) | Distance from the path cost; `movement:unreachable`; path stored and returned. |
| [011](../011-outposts/spec.md), [006](../006-city-lifecycle-gathering/spec.md) | Settling rules of [§5](#5-settling); coefficients from terrain. |
| [016](../016-system-controlled-players/spec.md), [025](../025-lawless-human-faction/spec.md) | Spawn on livable cells; AI targeting may keep straight-line distance as a heuristic, movements use paths. |
| [021](../021-admin-operator-tools/spec.md) | Admin world page: seed, version, proportions, a full-world preview image; combat simulator terrain select. |
| [024](../024-player-combat-pvp/spec.md), [029](../029-city-defenses/spec.md) | Terrain defense multiplier on troops only. |
| [030](../030-intelligence/spec.md) | Spy reports of a movement show its path. |
| [035](../035-faction-exchange/spec.md) | Exchange convoys use paths. |
| [044](../044-world-map-revamp/spec.md) | Terrain endpoint shape, shaded relief, two farther zoom levels, water/solar overlay metrics, path drawing. |
| [045](../045-movements-revamp/spec.md) | Wizard shows the path and the route summary. |
| [048](../048-battle-wreckage/spec.md) | Pickup movements use paths. |
| [049](../049-exploration-sites-events/spec.md) | Site terrain rules remapped (below); site count scales with land cells (today 80 on 10 000 cells → about 1 per 125 land cells); chain anchors use the new terrains. |
| [050](../050-relics/spec.md) | Area powers (e.g. « Relevé ») and transfers work on the bigger grid; dig sites placed on passable cells. |
| [053](../053-world-events/spec.md) | Region radius × 2.5 (larger map); horde waves use paths; regions skip water. |

### Site terrain rules (049) remapped

| Site type | Old rule | New terrains |
| --- | --- | --- |
| Bunker | ruins | `hills`, `mountain`, `ruins` |
| Convoy | forest or ruins | any passable cell with `road` |
| Tower | ruins | `megacity`, `ruins` |
| Laboratory | ruins | `datacenter`, `megacity` |
| Grove | forest | `forest`, `marsh` |
| Depot | forest or ruins | `ruins`, cells with `road` |
| Autel des cendres | any | `scorched_plain`, `desert`, `dunes` |
| Source souterraine | lake or shore | cells next to `lake`, or with `river` |

Chain steps that required `RUINS` accept `ruins` and `megacity`; those that required `FOREST` accept `forest` and `marsh`. Content validation (049) fails at boot if a site type or chain step has no candidate cell.

## 10. Persistence

Migration `00030_world_terrain` (after 053's `00029`):

- `cell`: drop `type`; add `terrain` (text, not null), `altitude` (smallint, not null), `features` (smallint, not null, default 0).
- New table `world`: `id`, `seed` (integer), `size` (smallint), `generator_version` (smallint), `generated_at`.
- `movement`: add `path` (text, nullable; compressed cell list). Existing movements are not migrated (the world is reset).
- Insert of 160 000 cells at first boot in batches (target < 15 s); `WorldCellCache` keeps the terrain arrays in memory.

### Reset procedure (development)

The slice ships a script `yarn workspace @eoneom/server db:reset` that drops and recreates the configured database after a confirmation prompt (refused when `NODE_ENV=production`); the next boot migrates and generates the world. Players sign up again; `ADMIN_PLAYER_NAMES` makes the admin again on signup.

## Testing

| Area | Tests |
| --- | --- |
| Generator | Determinism (same seed → identical arrays); target proportions over 20 seeds; connectivity of passable land; rivers flow downhill and end in sea or lake; no `forest` in hot-dry cells; every megacity is on or next to water. |
| Coefficients | Table values, feature modifiers, clamping to [0.5, 2.0]. |
| Pathfinding | Straight path on open plain; detour around a lake; road preferred when cheaper; river cost and bridges; no corner cutting; unreachable destination; budget under 30 ms on a 400 × 400 fixture. |
| Movement | Duration from path cost for every movement kind; path returned by list, get and estimate. |
| Settling | Each forbidden terrain rejected for cities and outposts; spawn only on livable cells. |
| Combat | Terrain multiplier per terrain, shown in the report; simulator select. |
| Sites | Remapped rules; boot validation fails when a rule has no candidate. |
| Web | Terrain decoding; hillshade; river/road line building; new zoom levels; path drawing; hover card. |
| Script | `world:preview` writes a PNG and prints proportions. |

## Out of scope

- A world that changes over time (rising sea, spreading deserts): a later slice using 053.
- Named regions and region-specific resources (« local resources per region » stays « maybe later »).
- Drawn terrain tiles (047 follow-up).
- Weather and seasons.
- Faction home terrains.

## Implementation notes

- **Generator** (`core/world/generation/`, version 1): `height.ts` (fractal noise, warped super-ellipse continent mask, ridged ranges, edges forced to sea), `erosion.ts` (2 smoothing passes, 8 thermal passes), `normaliseAltitude` maps the lowest 22.5 % of the cells under 64 and 29 % under 72, `hydrology.ts` (ocean and newly flooded coast by flood fill from the edge, priority-flood pit filling with a flat epsilon, basins ≥ 12 cells and 0.6 deep become lakes, steepest-descent flow and accumulation), `rivers.ts` (catchment ≥ 260 cells on 400 × 400), `climate.ts` (patchy temperature with lapse and lake/sea cooling, moisture with nearness to water, sea upwind and a rain shadow over 28 cells upwind of a seeded wind), `biome.ts`, `human.ts`, `connectivity.ts`, `coefficients.ts`. A 400 × 400 world generates in about 0.65 s.
- **Proportions by quantiles**: the biome classes are thresholds on this world's own altitude and climate distributions (relief 20.7 % of the land before the human layer, peaks 1.7 %, marsh 7.2 % with the flooded coast and deltas, heat 27 % with dried lakes, forest 3 % only where colder than the median and wetter than the 55th percentile, dead forest 5 % in the warm half), so every seed lands near the targets: over the 20 seeds of the test, water 29–32 %, forest 2.4–2.8 %, heat 23–25 %, relief 20–21 %, peaks 1.7 %, human 7.8–8.2 %, marsh 5.9–6.7 %, livable 92 %, 24–50 river mouths.
- **Flooded coast**: cells between 64 and 72 connected to the ocean become marsh next to the land (noise) or within 2 cells of a river, sea elsewhere; the human layer turns those within 12 cells of a megacity, and a few river-mouth spots, into drowned cities.
- **Human layer**: megacities (one per 21 000 land cells, at least 2, spaced 17 % of the world, centre on or next to a river, the sea or a lake), core radius 3.6–5.2 with underground and ruined suburbs to 7.5–10; towns on the best remaining scores with three spacing passes until the human share reaches 8 % less 1.1 % of data centres; roads link every settlement to its nearest linked one plus each megacity to its two nearest megacities, along a road-building cost (rivers cost 6 more, reusing a road 0.35), with bridges on river crossings; dams on the outlets of the largest lakes (≥ 20 cells); data-centre rectangles on flat open land within 4 cells of a river and a road. Salt flats are never built on (rivers end there).
- **Connectivity**: components of passable cells under the movement rule; pockets cut off by peaks get a lowered pass, islands of 400+ cells a marsh ford (≤ 40 cost), drowned-city patches a flooded street of one sea cell; the rest sinks (sea, or drowned city for built cells, then a second pass). Every generated world is one passable component.
- **Pathfinding** (`core/world/path/`): `PathFinder` precomputes each cell's entry cost and a component label (unreachable answered without search), reuses its buffers and a typed binary heap; `encoding.ts` stores `movement.path` as « x,y: » plus run-length direction letters and returns turn points. The app reaches it through `RoutePort` (`TerrainRoutePort` over `WorldCellCache`; specs bind `OpenGroundRoutePort`, open plain everywhere) and `planMovementRoute`. Datacenter cells cost 1.25 (not in the table, like ruins).
- **Movements**: every `TroopService.createMovement` caller plans a route (create, return trips, reinforcement returns, wreckage hauls, exchange convoys and their redirections, horde waves); relic transfers use the route cost too. Base movements to sea, lake or peaks fail with `outpost:terrain-not-allowed` before routing. `GET /troop/movement`, `GET /troop/movement/:id` and the estimate return `path` (turn points; `[origin, destination]` for rows without one), the estimate also `route: { steps, road_steps }`; incoming attacks carry `path` with the origin (Détection ≥ 2).
- **Cells**: migration `00030_world_terrain` adds `water_coefficient` too: the water purifier coefficient is now set by the terrain (it was hard-coded to 1). 160 000 cells and their resource stocks are inserted in batches of 4 000 rows.
- **Combat**: `CombatModifiers.terrain` multiplies the defending side's troop life pool (own stacks and reinforcements, after exposure), never defenses; `battle.state_json.terrain` feeds the report line. Expedition skirmishes pass the site's terrain to the guardians.
- **Sites**: `SiteTerrainRule` is `{ kind: 'any' }` or `{ kind: 'match', terrains, features?, lake_shore? }` (8-neighbourhood shore); spawns draw each type's candidates by a lazy shuffle, so a 900-site boot fill stays fast. Target `round(land / 125)`, per run `max(5, ceil(target / 16))`. The boot logs and refuses a world where `siteRuleProblems` reports a type or chain anchor without candidates.
- **Terrain endpoint**: gzip once per process (≈ 106 kB for seed 20261128), ETag `"seed:version"` with 304 on `If-None-Match`. `Cache-Control: public, max-age=31536000, immutable` is sent only under `?key=seed:version`; the plain URL answers `public, no-cache`, because a database reset gives a new world under the same URL and an immutable answer would pin the old one for a year.
- **Web**: `modules/map/relief.ts` (decoding, French labels, palette, hillshade, feature segments), `layers/terrain.tsx` (one 400 × 400 canvas per downloaded world, drawn scaled without smoothing, lines and marks per zoom), `layers/path.tsx` (the wizard's planned route dashed, the selected or hovered movement's route solid; overview arrows stay straight), minimap at half a pixel per cell over the same canvas with an ImageData fog, zoom levels 7 and 8 (81 and 161 rows) with dot markers, cell menu reasons (« Infranchissable (Lac) », « Pas d'avant-poste ici (Sommet) », « Pas de ville ici (Montagne) »), « Eau » and « Solaire » overlay metrics, report « Terrain : … (défense ×1,15) », simulator « Terrain de la bataille », admin « Monde ».
- **Scripts**: `world:preview` (`scripts/world-preview.ts`, rendering in `adapter/world/preview.ts`) and `db:reset` (`scripts/db-reset.ts`: types the database name to confirm, refuses `NODE_ENV=production` and the `postgres` database, `DROP DATABASE … WITH (FORCE)` then `CREATE DATABASE` through the `postgres` maintenance database).
- **Measured**: A* p95 7.9 ms (p50 2.5 ms, max 13 ms) over 300 random pairs on seed 20261128; first boot on an empty database: generation 0.6 s, insert 3.6–3.9 s.

## Follow-ups

- **Visual pass**: the relief palette, hillshade strength, line widths and the far zoom levels were checked through tests, the build and the PNG previews, not in a browser.
- **Overview arrows**: movement arrows stay straight; only the selected or hovered movement and the planned route follow the path. The moving dot could follow the path.
- **System AI**: targeting radii (cells) were kept from the 100 × 100 world; they cover a smaller share of the continent.
- **Constants in cells**: anchor distances of chains, relic area radii, caravan reach (20) and horde origin distances were kept; review them with play data.
- **Coefficient table**: datacenter movement cost (1.25) was added; sea, lake and peak coefficients are neutral (never settled).
- **Movement test fixtures**: `path` is optional in the API types so older fixtures and cached answers still type-check; the server always sends it.

## Guilds ([`056`](../056-guilds/spec.md))

« Tracer une route » (Convoyeurs, Relais level 3, once per week) lays the `road` feature along the fastest path of up to 10 cells: `world.road_revision` is part of the `/world/terrain` key and ETag (`seed:generator_version:road_revision`), `WorldCellCache` reloads with the path finder, and `world:roads-updated` makes clients refetch the terrain.

## Terraforming ([`060`](../060-terraforming/spec.md))

Terrain coefficients never change: terraforming stores a bonus per resource in `cell_improvement` (numeric, hundredths) and the cell repository returns `min(3.5, base + bonus)` (plasma stays 1). `toRow` writes the base values only; the world cache and the path finder are unaffected; the exploration query overlays the fresh improvements on the cached base.

## Evidence index

| Area | Path |
| --- | --- |
| Generator | `apps/server/src/core/world/generation/*` (`generator.ts`, `height.ts`, `erosion.ts`, `hydrology.ts`, `rivers.ts`, `climate.ts`, `biome.ts`, `human.ts`, `connectivity.ts`, `coefficients.ts`, `grid.ts`, `noise.ts`, `random.ts`, specs `generator.spec.ts`, `biome.spec.ts`, `coefficients.spec.ts`) |
| Terrain values | `apps/server/src/core/world/value/terrain.ts`, `feature.ts`, `world-info.ts`, `core/world/constant/terrain.ts`, `core/world/cell/entity.ts` |
| Pathfinding | `apps/server/src/core/world/path/*` (`finder.ts`, `cost.ts`, `heap.ts`, `encoding.ts`), `app/port/route.ts`, `adapter/world/route.ts`, `adapter/world/open-route.ts`, `app/command/troop/movement/route.ts` |
| Movements | `app/command/troop/movement/create.ts`, `shared.ts`, `finish/exchange.ts`, `finish/base.ts`, `app/command/troop/reinforcement/return-home.ts`, `app/command/wreckage/battle.ts`, `app/command/exchange/place.ts`, `app/command/world-event/horde.ts`, `app/command/relic/transfer.ts`, `app/query/troop/movement/estimate.ts`, `web/handler/troop/movement/*` |
| Settling, spawn | `app/command/city/settle.ts`, `app/service.ts` (`selectCityFirstCell`), `core/player/system/expansion-cell.ts` |
| Combat | `core/combat/combat-service.ts`, `core/combat/type/battle-stack.ts`, `app/saga/finish/attack.ts`, `core/expedition/effects.ts`, `app/query/communication/report/get.ts`, `web/handler/admin/combat-simulator/post.ts`, `core/combat/terrain-combat.spec.ts` |
| Sites, events | `core/site/placement.ts`, `core/site/constant/rules.ts`, `content/exploration/site-types.ts`, `content/exploration/chains/*`, `app/command/site/target.ts`, `app/command/site/validate-world.ts`, `core/world-event/region.ts`, `core/world-event/constant/rules.ts`, `app/command/world-event/plan.ts`, `opportunity.ts` |
| World, terrain endpoint, admin | `app/command/world/generate.ts`, `app/query/world/world-cells.ts`, `app/query/world/terrain.ts`, `web/handler/world/terrain.ts`, `app/query/world/admin.ts`, `web/handler/admin/world/index.ts`, `adapter/database/repository/world.ts`, `cell.ts`, `resource-stock.ts` |
| Migration | `apps/server/src/adapter/database/migrations/00030_world_terrain.ts` |
| Scripts | `apps/server/scripts/world-preview.ts`, `apps/server/src/adapter/world/preview.ts`, `apps/server/scripts/db-reset.ts` |
| API client | `packages/api-client/src/endpoints/world/terrain.ts`, `get-cells.ts`, `exploration.ts`, `troop/movement/{list,get,estimate,incoming}.ts`, `admin/world.ts`, `admin/combat-simulator.ts`, `types/report-battle.ts` |
| Web | `apps/web/src/modules/map/relief.ts`, `modules/map/layers/terrain.tsx`, `modules/map/layers/path.tsx`, `modules/map/{page,minimap,hover-card,legend,cell-menu,markers,viewport,overlays,search,toolbar}.ts(x)`, `modules/movement/send/{index,step-summary}.tsx`, `modules/movement/format.ts`, `modules/communication/report/{details.tsx,translations.ts}`, `modules/admin/combat-simulator/page.tsx`, `modules/admin/world/page.tsx`, `routes/admin/world.tsx` |
| Docs | `CONTEXT.md`, [`specs/README.md`](../README.md), cross-link sections in [`005`](../005-world-grid-visibility/spec.md), [`006`](../006-city-lifecycle-gathering/spec.md), [`010`](../010-troop-movement-combat/spec.md), [`011`](../011-outposts/spec.md), [`016`](../016-system-controlled-players/spec.md), [`021`](../021-admin-operator-tools/spec.md), [`024`](../024-player-combat-pvp/spec.md), [`025`](../025-lawless-human-faction/spec.md), [`029`](../029-city-defenses/spec.md), [`030`](../030-intelligence/spec.md), [`035`](../035-faction-exchange/spec.md), [`044`](../044-world-map-revamp/spec.md), [`045`](../045-movements-revamp/spec.md), [`048`](../048-battle-wreckage/spec.md), [`049`](../049-exploration-sites-events/spec.md), [`050`](../050-relics/spec.md), [`053`](../053-world-events/spec.md) |

## Assumptions (confirm on review)

1. **Plasma coefficient stays 1** everywhere; terrain drives plastic, mushroom, water and solar only.
2. **Cities are forbidden on mountains and drowned cities**, outposts are allowed there (forward posts). Only sea, lake and peaks block outposts.
3. **Distance unit 2 500 per step** (× 4 faster per cell) so a typical trip lasts as long as today; cross-continent trips (≈ 400 steps on open ground) take about a day at speed 1 with `GAME_TIME_SCALE=1`.
4. **Diagonal moves allowed** (cost × 1.414), which makes paths look natural on the bigger grid.
5. **Terrain defense applies to defending troops only**, not to city defenses; the multiplier values in [§7](#7-combat) are a first balance pass.
6. **Two farther zoom levels** (≈ 81 and 161 rows) are added to the six existing ones.
7. **Reset by dropping the database**; player accounts are not kept.
8. **System players** spawn anywhere livable like humans; no faction home terrain.
9. **053 regions** scale their radius by 2.5 and skip water cells.
10. **049 site count** scales to about one site per 125 land cells (≈ 900 sites).

## Fog and reconnaissance (slice 064)

`GET /world/terrain` is per viewer: Inconnu cells carry terrain index 255 (`unknown_index`), altitude 0 and no feature; `private, no-cache` with an ETag on the world key and the viewer's knowledge key (no more `?key` immutable cache). See [`064`](../064-fog-and-reconnaissance/spec.md).

§4 step costs apply in full on cells the moving player knows; on Inconnu cells only the terrain and the river crossing count, without road, dry riverbed, bridge nor dam (2026-12-09, [064 « Paths under the fog »](../064-fog-and-reconnaissance/spec.md#paths-under-the-fog-2026-12-09)). System players and hordes plan with the whole map.
