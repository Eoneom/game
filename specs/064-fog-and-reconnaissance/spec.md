# Slice 064 — Fog and reconnaissance: a map to discover

**Status**: Implemented on `main` (slice 064): migration `00039_fog_and_reconnaissance` (per-player bitmap `player_map`, sightings, contacts, `field_post` in its 068 shape, report map blocks, `movement.arrive_at`; the alpha's knowledge converted, `exploration` / `exploration_cell` dropped), the `FogPort` with `revealCells` behind every source of knowledge, server-side filtering of terrain, markers, cells, sites, targets and wreckage, `GET /world/sightings`, reconnaissances (`/troop/post/*`), the `world:cell-unknown` gate, alliance sharing on read, and the web map in three states. See [Implementation notes](#implementation-notes).

**Index**: Fog and reconnaissance: a map to discover

## Summary

Today the whole continent is known from the first minute. `GET /world/terrain` sends the terrain of all 160 000 cells (`app/query/world/terrain.ts`, from `WorldCellCache` in `app/query/world/world-cells.ts`), `GET /world/markers` and `GET /world/cells` send every city and outpost of every player (`app/query/world/markers.ts`, `get-cells.ts`), and `GET /world/sites` sends every public site « regardless of fog » ([`049`](../049-exploration-sites-events/spec.md)). Exploration only hides coefficients (`GET /world/exploration`) and wreckage ([`048`](../048-battle-wreckage/spec.md)); the map merely hatches unexplored cells when a terrain overlay is on, and the minimap darkens them ([`044`](../044-world-map-revamp/spec.md) « Fog »). An `explore` movement reveals **one** cell (`AppService.getExploredCellIds` returns `[cell.id]`) and the troops go home (`app/command/troop/movement/finish/explore.ts`).

This slice makes the map something players **discover**:

1. **Real fog.** A cell never seen shows **nothing**: no terrain, no settlement, no site. The server filters every answer, so the hidden map cannot be read from the browser.
2. **Three cell states**: **« Inconnu »** (never seen) → **« Cartographié »** (seen once: terrain, coefficients, sites; settlements as last seen, « vue il y a … ») → **« En vue »** (live, within the vision of the player's cities, outposts and scouts in reconnaissance: settlements current, foreign troops passing through visible).
3. **Scouts stay out.** A party of scouts that arrives on an `explore` no longer comes home: it stays **« En reconnaissance »** on the cell, watches around it, and the player sends it **« Avancer vers… »** (onward from there) or **« Rentrer »**. Each arrival maps a disc around the cell and every cell crossed on the way.
4. **Alliances share the map**: members see each other's Cartographié and En vue cells.
5. **Reasons to explore**: public sites are hidden until found, **« Premier contact »** when another player's city appears, trouvailles reward new ground, a **« Cartographe »** achievement, a Guide step and a map share on profiles.

The live alpha keeps its world: existing knowledge becomes Cartographié, plus a disc around every settlement ([§13](#13-migration-of-the-alpha)).

**Depends on**: [`005`](../005-world-grid-visibility/spec.md) (grid, exploration), [`010`](../010-troop-movement-combat/spec.md) (explore, return trips), [`012`](../012-communication-reports/spec.md) (reports), [`016`](../016-system-controlled-players/spec.md) / [`025`](../025-lawless-human-faction/spec.md) / [`058`](../058-smarter-ai-players/spec.md) (system players), [`017`](../017-realtime-websocket/spec.md) (events), [`024`](../024-player-combat-pvp/spec.md) (field stacks), [`028`](../028-command-center-shelter/spec.md) (movement cap), [`030`](../030-intelligence/spec.md) (Espionnage, Détection), [`033`](../033-alliances/spec.md) (alliances), [`044`](../044-world-map-revamp/spec.md) (map, minimap, cell menu, targets), [`045`](../045-movements-revamp/spec.md) (movements panel, send wizard), [`048`](../048-battle-wreckage/spec.md) (wreckage knowledge), [`049`](../049-exploration-sites-events/spec.md) (sites, expeditions, trouvailles), [`052`](../052-quests-and-achievements/spec.md) (counters, Guide, achievements), [`054`](../054-player-profiles/spec.md) (profiles), [`055`](../055-world-generation/spec.md) (terrain arrays, paths), [`057`](../057-game-shell/spec.md) (panels, radio). Touches [`050`](../050-relics/spec.md), [`053`](../053-world-events/spec.md), [`056`](../056-guilds/spec.md), [`060`](../060-terraforming/spec.md), [`061`](../061-resource-routes/spec.md).

## Decisions (locked)

Owner decisions (interview and review, 2026-12-03; review answers marked « review »), then the decisions this spec takes on top of them (marked « spec »).

| Topic | Decision |
| --- | --- |
| **Fog** | **Real fog, everything hidden.** An Inconnu cell shows no terrain, city, outpost or site (parchment on map and minimap). The server filters terrain, markers, cells, sites, targets and every other read. |
| **Cell states** | **Inconnu → Cartographié → En vue.** Cartographié = terrain, coefficients, sites, settlements as last seen per player. En vue = live, within the vision radius of cities, outposts and scouts in reconnaissance; foreign movements crossing it are visible. Radii tunable in one constants file. |
| **Scouts stay** | After an `explore` arrival scouts stay **« En reconnaissance »**; the player sends them **« Avancer vers… »** (a new explore hop from their cell) or **« Rentrer »**. An arrival maps a disc around the cell **and** the cells crossed. |
| **Alliance** | Members **share** Cartographié and En vue. |
| **Reasons to explore** | Sites hidden by the fog, « Premier contact », trouvailles on the way, « Cartographe » achievement and a Guide step, map share on profiles. |
| **Start** | A disc of radius **4** around the first city is Cartographié at signup; a new city maps a disc too. |
| **Signup site** (review) | Signup also maps the cell of the **nearest active tier-1 public site within 15 cells** of the first city, if any, so the Guide's « Explorer un site » step stays reachable. |
| **Outpost disc** (review) | A new or captured outpost maps a disc of radius **2** (13 cells), as large as its vision: confirmed. Détection 4 widens outpost vision to 3 and maps the new ring ([§4](#4-what-reveals-cells)). |
| **Alpha** | **No reset**: explored cells become Cartographié, plus a disc around every city and outpost. |
| **System players** | **Ignore the fog** server-side; their own settlements follow the same visibility rules for others. |
| Reconnaissance model (spec) | The scouts become a **field stack** on the cell (troops with `movement_id` null, as [`024`](../024-player-combat-pvp/spec.md) attack survivors already are) plus a **`reconnaissance` row** that counts toward the movement cap. No waiting movement row: the stack is then attackable with no new combat code, and `createTroopMovement` already departs from any cell holding the player's stationary troops ([§5](#5-reconnaissance)). |
| Who stays (spec) | Only a party made **only of scout-role units** stays, carrying **no cargo**, owned by a **human** player, on a cell with **no settlement and no other player's troops**. Anything else returns home as today. A mixed party still maps the disc if it holds a scout. |
| Danger (spec) | A reconnaissance is a field stack: **attackable and spyable** by players of another faction who can see it, and listed in the defender's incoming attacks (030). Scouts lose almost any fight; that is the risk of watching. |
| Time limit (review) | **24 h** (not scaled: a human delay, like the 6 h site choice of 049), reset to 24 h by « Prolonger » or any new arrival. On expiry the scouts come home on their own. |
| Storage (spec) | One **bitmap per player** (`player_map.mapped`, 20 000 bytes) replaces the `exploration` / `exploration_cell` rows; settlement snapshots in `map_sighting`. |
| Alliance sharing (spec) | **Computed on read** (union of the members' bitmaps, snapshots and vision sources). On leave, kick or dissolve the departing player **keeps** the alliance's Cartographié knowledge as it was (copied into their own bitmap) and loses En vue at once. |
| Inconnu-cell actions (spec) | Only **« Explorer »** (and « Avancer vers… » from a reconnaissance), plus actions on public world-event points (caravan, surfacing site) and cell-target relic powers. Everything else needs the cell Cartographié; the server refuses with `world:cell-unknown`. |
| Incoming attacks (spec) | Détection keeps its levels (030). From level 2 the origin and path are shown as today, drawn over the fog; when the attack is **created** and the defender's effective Détection is ≥ 2, the **origin cell becomes Cartographié** for the defender (one cell, with its settlement snapshot). Otherwise the defender maps it after the battle. |
| Vision technology (spec) | **No new technology.** **Détection 4** adds +1 to the vision of every city and outpost; **Espionnage 3 and 6** each add +1 to the radius scouts map on arrival. |
| Accepted leaks (review) | Two small leaks are **accepted**: an estimate or an own route toward an Inconnu cell shows where obstacles bend the path (turn points only, no terrain), and an order resolved live may fail or meet something else when the target has vanished since its sighting (for example an attack on a city that no longer exists). Neither is patched. |

## Vocabulary (to add to `CONTEXT.md` on implementation)

| Term | Meaning |
| --- | --- |
| **Fog** (*brouillard*) | What a player does not know of the map. |
| **Inconnu** | A cell the player (and their alliance) has never seen: nothing is shown. |
| **Cartographié** | A cell seen at least once: terrain, coefficients and sites are known; settlements are shown as last seen. |
| **En vue** | A Cartographié cell inside the current vision of the player or an ally: everything on it is live. |
| **Vision** (*champ de vision*) | The Manhattan disc around a vision source (city, outpost, reconnaissance) whose cells are En vue. |
| **Reveal** (*révéler*) | Making cells Cartographié (and refreshing their snapshots). Every source of knowledge goes through one command. |
| **Reconnaissance** | A party of scouts staying on a cell after an explore: a field stack with a vision of its own, counted in the movement cap. |
| **Hop** (*avancée*) | An explore sent from a reconnaissance (« Avancer vers… »). |
| **Sighting** (*relevé*) | A per-player snapshot of the settlements of a cell at the time it was last seen. |
| **Premier contact** | The first time a player sees any settlement of another player. |

*Avoid*: « exploré » in UI copy (use « Cartographié »), « brouillard de guerre », « sentinelle » (a unit name).

## 1. Cell states

| State | Terrain, altitude, features | Coefficients | Public sites | Settlements | Foreign field stacks and movements | Wreckage (048) |
| --- | --- | --- | --- | --- | --- | --- |
| **Inconnu** | Hidden (parchment) | Hidden | Hidden | Hidden | Hidden | Hidden |
| **Cartographié** | Shown | Shown (effective, 060) | Shown **live** (a site spawned later on a mapped cell appears) | **Last seen** (sighting, « vue il y a 3 j ») | Hidden | Records as today; event wreckage live as today (« on explored cells ») |
| **En vue** | Shown | Shown | Shown live | **Live** | **Live** (stacks with owner; movements on their visible stretch, [§7](#7-sightings-foreign-troops-in-view)) | As Cartographié |

- Knowledge is **per player**; the effective knowledge of a viewer is the **union with their current alliance members** ([§8](#8-alliance-sharing)).
- En vue cells are always Cartographié: every vision disc is revealed when its source appears, and again when Détection 4 widens it ([§4](#4-what-reveals-cells)). The mapped discs of §2 are therefore never smaller than the matching base vision.
- A player's **private sites** (049 traces and dig sites) stay visible to them on any cell: their location comes from the Journal. **Surfacing sites** (050) and **world event regions and points** (053) are public announcements and stay visible on any cell.
- Distances are **Manhattan**, like `reveal_area` (049) and the targets scan (044). A Manhattan disc of radius r holds 2r² + 2r + 1 cells (r 1 = 5, 2 = 13, 3 = 25, 4 = 41).

## 2. Vision and reveal radii

All in `core/world/fog/constant.ts`, read by both sides (exported by the API client).

| Constant | Value | Role |
| --- | --- | --- |
| `START_MAPPED_RADIUS` | 4 | Disc revealed around the first city at signup (owner decision). |
| `CITY_MAPPED_RADIUS` | 4 | Disc revealed when a city is founded (settle) or captured. |
| `OUTPOST_MAPPED_RADIUS` | 2 | Disc revealed when an outpost (temporary or permanent) is created or captured (owner decision). |
| `CITY_VISION_RADIUS` | 3 | En vue around each city. |
| `OUTPOST_VISION_RADIUS` | 2 | En vue around each outpost. A separate constant from `OUTPOST_MAPPED_RADIUS`; the base vision may never exceed it, since a vision disc is always Cartographié. |
| `RECONNAISSANCE_VISION_RADIUS` | 1 | En vue around each reconnaissance. |
| `SETTLEMENT_VISION_DETECTION_LEVEL` / `_BONUS` | 4 / +1 | Détection 4 widens city and outpost vision by 1. |
| `SCOUT_REVEAL_RADIUS` | 1 | Disc mapped around the destination of an explore that holds a scout. |
| `SCOUT_REVEAL_ESPIONAGE_LEVELS` | [3, 6] | Each level reached adds +1 (radius 3 at Espionnage 6). |
| `RECONNAISSANCE_MAX_STAY_MS` | 24 h, not scaled | Time limit of a reconnaissance (owner decision). |
| `RECONNAISSANCE_LOCAL_EXPLORE_MS` | 10 min, scaled | An expedition launched on the reconnaissance's own cell ([§5](#5-reconnaissance)). |
| `TROUVAILLE_MIN_NEW_CELLS` | 3 | A plain explore rolls a trouvaille only when it revealed at least this many new cells. |
| `SIGHTING_LOOKAHEAD_MS` | 60 s, not scaled | How early a foreign movement's visible stretch is sent ([§7](#7-sightings-foreign-troops-in-view)). |
| `SIGHTINGS_POLL_MS` | 30 s | Web refetch period of `GET /world/sightings` while the map is open. |

Why these numbers:

- **City 3 / mapped 4.** A city watches the 25 cells around it; the ring at distance 4 is Cartographié but not live from minute one, so a new player sees the difference between the two states on their own doorstep. Public sites never spawn within 2 cells (Chebyshev) of a city (`SITE_MIN_CITY_DISTANCE`), so most sites lie outside the start disc and must be found.
- **Outpost 2.** Outposts are gathering camps with no buildings; a smaller footprint (13 cells) keeps cities the main eyes and still lets a chain of outposts watch a road. Mapping a disc of 2 makes outposts a cheap way to map, which is welcome (owner decision).
- **24 h stay.** Abandoned accounts do not keep slots and vision for long, and an active player keeps a post with one « Prolonger » a day (owner decision).
- **Reconnaissance 1 / reveal 1.** One party watches 5 cells: enough to see what passes on a road or around a site, not enough to replace a settlement. Mapping comes mostly from the **path**: a long hop maps a long strip, and Espionnage widens the disc at each arrival.
- **Détection and Espionnage instead of a new technology.** Détection is already « what you perceive of threats » and Espionnage « what your scouts can do » (030). Both sit in the Renseignement branch, are researched by the AI and need no new art, name or requirement. A command-center bonus was rejected: the command center already sets the movement cap, which now limits reconnaissances too.

**Vision sources** of a player: own cities (`CITY_VISION_RADIUS` + Détection bonus), own outposts (`OUTPOST_VISION_RADIUS` + Détection bonus), own reconnaissances (`RECONNAISSANCE_VISION_RADIUS`). The viewer's effective sources are their own plus their alliance members' (each with its owner's levels).

**En vue is computed on read**, not stored: sources are few (a big empire has a few dozen settlements and reconnaissances, a few hundred cells), so `VisionService.cells(sources)` is microseconds after three indexed reads (cities, outposts, reconnaissances of the viewer and allies) and the two technology levels. A per-request memo is enough; no cache to invalidate.

## 3. Storage

The `exploration` table holds one row per player and `exploration_cell` one row per explored cell (migration `00001_initial`); `PostgresExplorationRepository.syncCells` deletes and re-inserts **every** row on each update, and the entity loads every cell id as a UUID string. With discs and paths a player soon knows thousands of cells; that model does not scale.

| Table | Columns | Notes |
| --- | --- | --- |
| `player_map` | `player_id` uuid PK (→ `player` on delete cascade), `mapped` bytea not null (20 000 bytes: one bit per cell, index `(y − 1) × 400 + (x − 1)`, the `WorldCellCache` order), `mapped_count` integer, `revision` integer (bumped on every write), `updated_at` | Replaces `exploration` / `exploration_cell`. A reveal reads the row `FOR UPDATE`, ORs the bits in memory and writes it back (20 KB). |
| `map_sighting` | `player_id`, `x`, `y`, `kind` (`city` / `outpost`), `settlement_id`, `owner_player_id`, `city_name` (null for outposts), `city_size` (044 size hint, null for outposts), `outpost_type` (null for cities), `seen_at`; PK (`player_id`, `x`, `y`, `kind`) | One row per settlement seen; a cell seen empty has no row. Owner name, faction and alliance tag are read live from the owner id (they are not location data). |
| `player_contact` | `player_id`, `other_player_id`, `first_seen_at`, `x`, `y`; PK (`player_id`, `other_player_id`) | « Premier contact » happens once per pair. |
| `reconnaissance` | `id`, `player_id`, `cell_id`, `x`, `y`, `arrived_at`, `expires_at`; unique (`player_id`, `cell_id`) | One per player and cell; the troops are the player's stationary troops on that cell. |
| `movement.arrive_at` | timestamptz, nullable | Set at creation by `TroopService.createMovement` (today only the finish job knows it): the sightings query filters on it. Rows created before the migration stay null and fall back to `resolveMovementArriveAt`. |
| `report_exploration` | `report_id` PK, `cells_revealed`, `path_cells`, `radius`, `outcome` (`reconnaissance` / `return`), `sites_found` jsonb, `contacts` jsonb | Map part of `exploration` and `expedition` reports ([§10](#10-reports-radio-and-events)). |
| `report_contact` | `report_id` PK, `other_player_id`, `x`, `y`, `kind`, `faction_code` | Report type `contact`. |

Domain value `MapKnowledge` (`core/world/fog/knowledge.ts`): `has({ x, y })`, `hasIndex(i)`, `reveal(indices) → { knowledge, newly: number[] }`, `union(other)`, `count()`. The `ExplorationEntity` and `repository.exploration` are removed; every caller moves to `repository.map_knowledge` (`get`, `getMany`, `reveal`, `copyInto`, sightings and contacts methods).

## 4. What reveals cells

**One command** does every reveal: `revealCells({ player_id, cells, at, source })` (`app/command/map/reveal.ts`), in the caller's transaction. It:

1. ORs the cells into `player_map` and gets the **newly** mapped ones;
2. refreshes the **sightings** of every given cell (new or already mapped): upserts the settlements on it, deletes rows of settlements gone;
3. records **first contacts** for owners never seen before ([§9](#9-reasons-to-explore));
4. lists the **public sites** on newly mapped cells (for the report);
5. calls 048 `revealWreckage` for the cells (replaces the separate calls);
6. counts `cells_mapped` += newly mapped (052), except for knowledge copied from an alliance;
7. after commit, emits `world:map-revealed` to the player and their online alliance members with the terrain and coefficients of the newly mapped cells.

For a **system player** it only does steps 1, 2 and 5 (their AI scoring still reads its own map, `ai-state.ts`): no contact, no counter, no event.

| Source | Cells | Today |
| --- | --- | --- |
| Signup (`app/command/player/bootstrap.ts`) | Disc `START_MAPPED_RADIUS` around the first city, plus the cell of the **nearest active tier-1 public site** within 15 cells if any (« Un voyageur vous a parlé d'un site… », radio INFO), so the Guide's « Explorer un site » step stays reachable | City cell + 4 neighbours (`AppService.getCellsAround`) |
| City founded (`app/command/city/settle.ts`) or captured (battle) | Disc `CITY_MAPPED_RADIUS` for the new owner | City cell + 4 neighbours (settle only) |
| Outpost created (`finish/base.ts`) or captured | Disc `OUTPOST_MAPPED_RADIUS` (2), or the widened vision disc (3) when the owner has Détection 4 | Nothing |
| Détection 4 reached (`app/command/technology/finish-research.ts`) | The widened vision disc of every own outpost (the city discs are already mapped at radius 4) | — |
| `explore` arrival (plain, expedition or hop) | Every cell of `movement.path` (origin to destination, [055](../055-world-generation/spec.md) encoding), plus the disc of the scout reveal radius around the destination when the party holds a scout-role unit (radius 0, the destination alone, otherwise) | The destination only |
| Successful spy (`finish/spy.ts`) | Target cell (snapshot refreshed: « vue maintenant ») | Same, without snapshot |
| Attack created against the player, effective Détection ≥ 2, not concealed (050), not misted (053) | Origin cell, for the defender | Nothing |
| Battle end (`apply-battle-outcomes.ts`) | Attacker's origin cell, for the defender, when not yet mapped | Nothing |
| Expedition `reveal_area` (049), relic powers « Relevé » / « Regard » (050), guild « Repérage » (056) | Their discs, unchanged sizes | Same cells, through `exploreCells` |
| Guild board job accepted on a target cell (056: « Raid commandé », « Espionnage commandé », « Récupération », « Repérage », « Expédition commandée ») | The target cell, for the member who takes the job (for « Expédition commandée », the site's cell, so the member sees the site they must reach) | Nothing (targets were always visible) |
| Fouilleurs exclusive building, weekly hidden-site reveal (056, `app/command/guild/exclusive.ts`, today `exploration.exploreCells(chosen sites' cells)`) | The cell of every site it reveals, through `revealCells` (sightings, contacts, counters and wreckage like any other reveal) | Same cells, through `exploreCells` |
| Alliance leave, kick, dissolve | Union of the alliance's knowledge, copied into the departing member's own bitmap with the latest sightings ([§8](#8-alliance-sharing)) | — |

**Vision loss snapshot.** When a vision source disappears (reconnaissance leaves, expires or is destroyed; outpost abandoned, destroyed or captured; city captured), the settlements of its disc are written as sightings for its former owner at that moment (`snapshotVision` in `app/command/map/sightings.ts`), so the map shows what was last seen there.

**Settlement changes in view.** When a settlement is created, captured, abandoned, destroyed or turned from outpost into city, `refreshSightingsAt(cell)` writes the change for every player who has the cell **En vue** through their own sources (players whose cities, outposts or reconnaissances lie within the largest vision radius, one bounded query). Allies get it through the union on read.

## 5. Reconnaissance

### Arrival of an explore

`finishTroopExploreMovement` becomes, in one transaction:

1. `revealCells` (path + destination disc) and the wreckage seen on the destination (unchanged report content).
2. System player → as today (plain explore, return trip), stop.
3. Expedition with its site still visible → as today: the troops wait at the site with their movement row (049). The stay is decided **after** the event resolves (below).
4. Trouvaille roll (12 %, 049) **only if** the arrival revealed at least `TROUVAILLE_MIN_NEW_CELLS` new cells.
5. **Stay or return** (`ReconnaissanceService.canStay` in `core/troop/reconnaissance/service.ts`): the party stays when **all** of these hold, otherwise the return trip is created as today:
   - every surviving unit has the `scout` role (`core/troop/constant/role.ts`: Explorateur, Chercheur, Émissaire cendré, Spore dérivante, Sentinelle, Ombre…);
   - it carries no resource (a trouvaille or expedition haul rides home);
   - the owner is a human player;
   - the cell holds **no city or outpost** (any owner) and **no stationary troops of another player** (no shared cells, which `resolveAttackTarget` cannot attack).
6. Staying: the troops are detached from the movement and **merged** into the player's stationary troops on the cell (as the base finish merges a garrison, `TroopService.mergeTroopsInCell`); the movement row is deleted; a `reconnaissance` row is created or, if the player already has one on that cell, its `expires_at` is reset to `arrived_at + RECONNAISSANCE_MAX_STAY_MS`. Job `reconnaissance.expire` is scheduled at `expires_at`. `reconnaissance:updated` (`arrived`) and `world:vision-changed` after commit.
7. The `exploration` report carries the map block and `outcome` ([§10](#10-reports-radio-and-events)).

**Expeditions.** After a site event resolves (choice or timeout, `app/command/expedition/finish.ts`), the same `canStay` test runs on the survivors and their haul: a scout-only party with nothing to carry stays in reconnaissance on the site cell; otherwise `createReturnBaseTrip` as today. Trouvailles follow the same rule.

### What the player can do

| Action | Endpoint | Rule |
| --- | --- | --- |
| **« Avancer vers… »** | `POST /troop/reconnaissance/:reconnaissance_id/advance` `{ destination, troops?, site_stance? }` | An `explore` movement whose **origin is the reconnaissance cell**, through `createTroopMovement`, with all the stack by default or a subset. Destination: any passable cell, Inconnu included; a site visible to the player makes it an expedition (049). Whole stack: the reconnaissance row is deleted in the same transaction and the movement **replaces** it for the cap check (`replaced_movement_count: 1`); subset: the rest stays and the new movement is checked normally. Destination = the reconnaissance's own cell is allowed only when it holds a site visible to the player: the expedition takes `RECONNAISSANCE_LOCAL_EXPLORE_MS` (as the local pickup of 048). |
| **« Rentrer »** | `POST /troop/reconnaissance/:reconnaissance_id/return` `{ location_id? }` | The whole stack leaves on a return trip (`is_return`, listed under « Retours », never checked against the cap: it replaces the reconnaissance) to the chosen own city or outpost, by default the **nearest own city** (Manhattan), else the nearest own outpost. |
| **« Prolonger »** | `POST /troop/reconnaissance/:reconnaissance_id/extend` | `expires_at = now + RECONNAISSANCE_MAX_STAY_MS`. |
| Anything else from the cell | `POST /troop/movement` with that origin | Refused: `reconnaissance:use-actions`. Spying or settling from a reconnaissance is out of scope. |

**Return trips of hops.** A hop's origin is a field cell, so its automatic return (arrival on a settlement cell, cargo found, a party that may not stay) cannot go back to `movement.origin` (a `base` arriving on an empty cell would found a temporary outpost). `createReturnBaseTrip` gets `home` from `resolveHome(player_id, from)`: the nearest own city, else outpost. A player with no settlement left loses the troops (deleted, ALERTE radio).

### Movement cap

`AppService.getMovementCapacity` counts `movement.countByPlayer` **plus** `reconnaissance.countByPlayer`: a reconnaissance holds one slot, as a waiting expedition does (049). The movement capacity query (`app/query/troop/movement/capacity.ts`) and the 045 meter read the same total (« Mouvements 7 / 9 dont 2 en reconnaissance »). A hop or a return that takes the whole stack replaces the slot; an arrival that stays turns the movement's slot into the reconnaissance's.

### Danger

- The stack is a **field stack**: `resolveAttackTarget` already accepts a single-owner stack of another faction (`BattleTargetKind.FIELD`), spies too (`resolveSpyTarget`), and `listIncomingAttacks` already warns the owner of attacks on stationary troops (030). Attacking or spying it needs the cell Cartographié; the stack itself is only **shown** to players who have the cell En vue ([§7](#7-sightings-foreign-troops-in-view)).
- After a battle on a reconnaissance cell (`apply-battle-outcomes.ts`): defender stack wiped → the reconnaissance is deleted (vision snapshot, `reconnaissance:updated` `lost`, the battle report already tells it); survivors (draw) → it stays.
- A temporary outpost (`base`) of another player arriving on the cell: the reconnaissance ends first and the scouts head home (« Un avant-poste s'est installé sur votre position »); an own `base` arriving there: the reconnaissance ends and the scouts join the new outpost's garrison.
- System players never attack field stacks today (058 targets settlements); unchanged.
- **Ombres** (056, `shadows.shade`): a reconnaissance whose stack holds **only Ombres** is hidden from players whose effective Détection is below 5 (the threshold at which Ombre missions become visible, 030 / 056): it is absent from their sightings ([§7](#7-sightings-foreign-troops-in-view)) and they cannot attack or spy it (`resolveAttackTarget` / `resolveSpyTarget` ignore such a stack for that sender, so the order meets an empty cell and fails with today's « no valid target » errors). From Détection 5 it is an ordinary reconnaissance. A stack mixing Ombres with other scouts is never hidden.

### Expiry

Job `reconnaissance.expire` (`adapter/job-queue/reconnaissance/expire.ts`) re-reads the row: extended or gone → nothing; otherwise the « Rentrer » path to the nearest own city, radio INFO « Vos éclaireurs en (12, 40) rentrent », `reconnaissance:updated` (`expired`).

## 6. Visibility rules

Every read that exposes coordinates, terrain or settlements, and what it does after this slice. « Known » = Cartographié for the viewer's effective knowledge (own ∪ alliance).

| Surface | Today | After this slice |
| --- | --- | --- |
| `GET /world/terrain` | Whole world, cached a year per world key, gzip once per process | **Per viewer**: unknown cells get terrain index `UNKNOWN_TERRAIN_INDEX` (255), altitude 0, features 0. ETag = world key + knowledge key (hash of the viewer's and allies' `player_map.revision`); `304` when unchanged; gzip kept in an LRU of 256 entries per process. No year-long immutable cache any more. |
| `GET /world/exploration` | Explored cells with coefficients | Known cells with coefficients (same tuples), plus `vision_sources` (own and allies' `{ kind, x, y, radius, owner_player_id }`), `mapped_count`, `land_count`, `revision`. |
| `GET /world/markers` | Every settlement in bounds | Settlements on **En vue** cells, live (`seen_at: null`); on other known cells, from the **sightings** union (`seen_at` = latest among the viewer and allies, `stale: true`); nothing on Inconnu cells. Own settlements always. |
| `GET /world/cells` (`full` and `terrain`) | Every cell, all settlements, sites | Unknown cells come back as `{ coordinates, known: false }` only; settlements and sites as in markers and sites. `explored_cell_ids` → known cells in bounds. |
| `GET /world/sites` | Every public and surfacing site, own private sites | Public sites on known cells; surfacing sites (050) everywhere; own private sites everywhere. |
| `GET /world/targets` | Settlements of system players and enemies within 15 cells of an own location | Same radius, **known settlements only** (live on En vue cells, else the sighting with `seen_at`). |
| `GET /world/intel` | The viewer's latest spy report on a cell | Unchanged (own reports). |
| `GET /world/wreckage` | Records, event wreckage on explored cells | Unchanged; « explored » now means known. |
| `GET /world/sightings` (new) | — | Foreign stacks on En vue cells and foreign movements on their visible stretches ([§7](#7-sightings-foreign-troops-in-view)). |
| Own movements on the map | Shown with their path | Unchanged: own troops, own route (the path polyline is drawn over the fog). |
| Incoming attacks (030) | Ring at Détection 1, origin and path from Détection 2 | Unchanged display, drawn over the fog. The origin cell becomes Cartographié at creation from Détection 2, otherwise after the battle ([§4](#4-what-reveals-cells)). |
| Spy reports (030) | Target coordinates, contents | Unchanged; the target was known to send the spy; a success refreshes the sighting. |
| Battle reports (024) | Both sides' coordinates | Unchanged; the defender maps the attacker's origin cell. |
| Rankings (034), player profiles and search (054) | Name, faction, alliance, city **count**, no coordinates (`app/query/player/profile.ts`) | Unchanged; profiles add the map share ([§9](#9-reasons-to-explore)). |
| Alliance member list (`app/query/alliance/mine.ts`, `listCitiesWithCoordinates`) | Members' cities with coordinates | Unchanged: allies share the map anyway. |
| Mail and chat (032) | Free text | Unchanged: typed coordinates give no knowledge; « Aller à » on them shows parchment. |
| World events (053) | Regions and points for everyone; own and allies' cities in the horde overview | Unchanged: public announcements, drawn over the fog. « Vendre à la caravane » allowed on an Inconnu cell. |
| Relic surfacing sites (050) | Public | Unchanged, visible and explorable on any cell. |
| Resource routes (061) | Own and allies' places | Unchanged. |
| Terraforming (060) | Improvements on explored cells; map mark | Known cells only (same rule, new word). |
| Guild board (056) | Coordinates behind `show_coordinates` | Unchanged; accepting a job maps its target cell for the member (« Expédition commandée » included). |
| Shadows salvager (056, `shadows.scavenger`: « révèle les épaves des cases qu'il traverse ») | Wreckage of every crossed cell | Wreckage of the crossed cells **that are known** to its owner only; it maps nothing itself (it is a carrier, not a scout). |
| Haulers road (056, Relais level 3: « tracer une route ») | Any passable cells | Every cell of the road must be **known** to the player; otherwise refused with `world:cell-unknown`. Roads already laid are unchanged and stay drawn over the fog. |
| « Aller à » (toolbar), « Mes emplacements » (HUD location switcher) | Any cell; own places | Unchanged; an Inconnu cell shows parchment. The location switcher also lists reconnaissances. |
| Send wizard destination preview (`apps/web/src/modules/movement/api/destination.ts`, 1 × 1 `GET /world/cells`) | Settlement and site from the live read | Reads the filtered answer: `unknown` (« Case inconnue »), `empty`, settlements with `seen_at` (« Ville ennemie [ABC] Brasier — vue il y a 3 j »). |
| Cell menu (`apps/web/src/modules/map/cell-menu.tsx`) | Unexplored empty cell: « Explorer »; a settlement on an unexplored cell keeps its actions | **Inconnu**: « Explorer » only (or « Explorer le site » on a visible private or surfacing site), caravan and relic powers as today. **Cartographié**: today's actions from the snapshot relation, with the hint « Vu il y a 3 j : la situation a pu changer » on a stale settlement. From a reconnaissance: « Avancer vers… » on any passable cell. |
| Minimap | Dimmed relief, fog on unexplored cells, own and allied dots, all markers | Parchment on Inconnu, dimmed relief on Cartographié, full relief on En vue; dots from the filtered markers. |
| Movement paths in `POST /troop/movement/estimate` and own movement lists | Full path | Unchanged: they are the player's own route. An estimate to an Inconnu cell reveals where obstacles bend the route: an accepted leak (owner decision; turn points only, no terrain). Since 2026-12-09 the route is planned with the player's knowledge ([Paths under the fog](#paths-under-the-fog-2026-12-09)): a road on an Inconnu cell no longer bends it. |

### Server gate on actions

`createTroopMovement` (human players only): when the destination cell is **not known** to the sender, every action except `explore` and `caravan` (to an active caravan point) is refused with `world:cell-unknown` (new `WorldError.CELL_UNKNOWN`). The `collect` check (`assertCollectDestination`) reads the same knowledge. At creation, an explore becomes an expedition only for a site **visible** to the sender, and a public site counts as visible only on a known cell; otherwise it is a plain explore and the site is found on arrival (listed in the report, and a staying party can then « Explorer le site » on the spot). Resolution of the target (city, outpost, field stack) stays live at creation and arrival as today: a stale snapshot only means the order may meet something else, and an order on a settlement that has vanished since its sighting fails with today's error. That is the second accepted leak (owner decision).

### Paths under the fog (2026-12-09)

Before this change the path finder (055 §4) planned every movement over the whole map, so a scout sent toward Inconnu cells followed an old road it could not know about, and the estimate's duration counted that road. Now **a movement plans its path, and so its distance and duration, with what its player knows** (own ∪ alliance map, the knowledge of [§8](#8-alliance-sharing)).

- **Cartographié cells** cost what 055 §4 says: terrain, road, dry riverbed, river crossing, bridge, dam.
- **Inconnu cells** cost their ground only (`unknownStepCostFactor`, `core/world/path/cost.ts`): the terrain cost and the river crossing (× 2) apply; the road, dry riverbed, bridge and dam are ignored. A hidden road neither attracts the path nor speeds the troops, and an Inconnu cell never costs less than the same cell once mapped, so staying ignorant never pays. The terrain itself stays the real one, like impassable cells: the fog hides terrain on the map too, but a uniform cost would make an Inconnu mountain faster than a mapped one. Path bends caused by terrain are the leak already accepted above (turn points only).
- **Passability** is unchanged: sea, lake and peaks stay impassable known or not (`movement:unreachable` as before).
- **« dont 12 de route »** (the estimate's `route.road_steps`) counts only steps onto road cells the player knows.
- **Where it applies**: `planMovementRoute` takes the moving player (`player_id`) and reads `FogPort.knownCells` once (`loadPathKnowledge`), or takes `known` when the caller already read it. Every route of a player goes through it: `createTroopMovement` (explores, attacks, transports, settlers, camps, expeditions, hops, route trips of 061), « Modifier » (redirect), return trips, reinforcement returns, outpost abandon, wreckage hauls, exchange convoys and their redirections, guild pickups and « Tracer une route », relic transfers, the terraform source cities (one read for every city), and the estimate, so **the ETA shown before sending matches the movement**. An interception's meeting search (068 `RoutePort.reach`) uses the interceptor's known cells too, so the meeting cell and the path to it agree; the reach cache is keyed by a digest of the bitmap.
- **System players** (`knownCells` → `null`), **hordes** (053, no player) and the AI's reach radius (058, `ai-state.ts`) keep the whole map, as system players ignore the fog ([§14](#14-system-players)).
- **Resource routes** (061) need no rule of their own: their places are the player's or an ally's, and each trip is a `createTroopMovement` planned with the owner's knowledge at departure.
- **Performance**: one knowledge read per command (the bitmaps of the player and their allies, as the terrain read does); the finder precomputes the Inconnu cost per cell and reads the bitmap only on cells whose two costs differ (roads, riverbeds, bridges, dams), so the search speed is unchanged.
- **Movements in flight** keep their stored path and `arrive_at`. Passage times along a path (`MovementTimeline`, `RoutePort.cumulativeCosts`, sightings) still spread the leg's duration over the cells by their real step costs, so they do not change when the player maps cells during the trip: the total duration is the planned one, only its split between cells follows the ground.

## 7. Sightings: foreign troops in view

`GET /world/sightings` (`app/query/world/sightings.ts`), polled every `SIGHTINGS_POLL_MS` while the map is open:

```ts
{
  stacks: {
    coordinates: Coordinates
    owner: { player_id, name, faction_code, alliance_tag }
    relation: 'ally' | 'faction' | 'enemy' | 'system'
    reconnaissance: boolean
  }[]
  movements: {
    id: string
    owner: { player_id, name, faction_code, alliance_tag }
    relation: 'ally' | 'faction' | 'enemy' | 'system'
    stretches: { points: [number, number][], enter_at: number, exit_at: number }[]
  }[]
}
```

- **Stacks**: other players' stationary troops on En vue cells without a settlement (reconnaissances and 024 occupation stacks). No count, no composition: a spy tells more. An Ombre-only stack is left out for a viewer below Détection 5 ([§5 Danger](#danger)).
- **Ombre missions**: a movement made only of Ombres (056) is left out for a viewer whose effective Détection is below 5, as 030 / 056 hide such missions from incoming-attack detection and 065 from passage alerts.
- **Movements**: other players' movements in flight (`arrive_at > now`), not concealed (050), not inside a mist region (053). For each, the path cells are timed by cumulative step cost (`PathFinder` costs, `core/world/path/cost.ts`) between `started_at` and `arrive_at`; the **stretches** are the maximal runs of consecutive cells in the viewer's vision. Only stretches with `exit_at ≥ now` and `enter_at ≤ now + SIGHTING_LOOKAHEAD_MS` are sent. Origin, destination, action and troops are never sent unless they lie inside a stretch (a token is drawn only along it). Pure helper `visibleStretches` in `core/world/fog/sighting.ts`.
- Cost: the in-flight movements of the world with decoded paths are cached per process for 5 s and shared by every viewer; each request intersects them with its vision set.
- Own and incoming movements keep their own sources (`GET /troop/movement`, `/troop/movement/incoming`) and are never duplicated here.

## 8. Alliance sharing

- **On read.** A viewer's knowledge is the OR of their `player_map` and their current members' (`getMany`, ≤ one 20 KB row per member); sightings are the union keeping the latest `seen_at` per settlement; vision sources are their own plus the members'. The server gate (§6) and every query use this union.
- **Writes stay personal.** A reveal writes the revealer's bitmap only; allies see it through the union and receive `world:map-revealed`.
- **Join** an alliance (invitation or application accepted, 033): `world:knowledge-changed` to the newcomer and the members; their clients refetch terrain and exploration.
- **Leave, kick, dissolve** (`app/command/alliance/depart.ts`, next to the 061 `onAllianceSplit` call): before the membership ends, `copyAllianceKnowledge` ORs the union into the departing player's bitmap and copies the latest sightings (with their `seen_at`). The departing player keeps the map as it was; En vue from former allies ends at once; `world:knowledge-changed` to both sides. Copied cells do not count in `cells_mapped` and record no contact. Rationale: what one has seen is remembered; alliances choose their members, and losing a whole map on a kick would punish the wrong side in a quarrel.

## 9. Reasons to explore

- **Hidden sites.** Public sites (049) show only on known cells; mapping a cell shows its sites live from then on, including those that spawn later. Finding them first matters because visits are limited (3–5, one per player).
- **« Premier contact ».** When a reveal or a sighting refresh shows a settlement of a player never seen before (no `player_contact` row, system players included), a `player_contact` row and a **`contact` report** are written: « Premier contact : [TAG] Joueur (Confédération) — ville Brasier en (88, 132) ». Radio INFO « Premier contact avec … » with « Voir sur la carte ». Counter `first_contacts`. Contacts at signup and in the migration are recorded silently (no report). Contacts are personal: an ally's discovery shows on the shared map but is not a contact of the viewer.
- **Trouvailles on the way.** The 12 % trouvaille (049) now needs at least `TROUVAILLE_MIN_NEW_CELLS` newly mapped cells, so it rewards new ground and cannot be farmed by hopping between two known cells.
- **« Cartographe »** achievement (052, public): counter `cells_mapped`, thresholds bronze 1 000, silver 5 000, gold 20 000 cells; the web shows the share of the continent next to it (`cells_mapped / land_count`, land = every non-sea cell, counted once from `WorldCellCache`).
- **Guide step** `guide_reconnaissance` « Pousser plus loin », inserted after `guide_explore` (`core/objective/constant/guide.ts`): counter `reconnaissance_hops` ≥ 1, reward 1 000 / 1 000, not skippable, `passed_with: 'guide_site'` (players already past « Explorer un site » skip it). Hint: « Vos éclaireurs restent sur place : depuis Déplacements › Reconnaissance, choisissez Avancer vers… ».
- **Profile** (054): « Carte : 3,2 % du continent » (public, from `cells_mapped`). No ranking in this slice.
- `explorations_finished` keeps counting every explore arrival, except a hop that mapped no new cell (no farming of « Éclaireur »).

## 10. Reports, radio and events

**Reports** (012):

| Report | Change |
| --- | --- |
| `exploration` | `report_exploration` row: `cells_revealed` (new cells), `path_cells`, `radius`, `outcome` (`reconnaissance` « Vos éclaireurs restent en reconnaissance » / `return`), `sites_found` (`[{ site_id, type, name, x, y }]`), `contacts` (`[{ player_id, name, faction_code, kind, x, y }]`). The wreckage seen stays in `resources`. |
| `expedition` | The same `report_exploration` row for the arrival (path and disc), and `outcome` after resolution. |
| `contact` (new) | `report_contact`; title « Premier contact ». |

**Radio** (057): INFO on a first contact, a site found (« Site repéré : Bunker effondré en (40, 12) »), a reconnaissance expired; ALERTE when a reconnaissance is destroyed.

**WebSocket** (017), all after commit:

| Event | To | Payload | Client |
| --- | --- | --- | --- |
| `world:map-revealed` | Revealer and online alliance members | `{ revision, cells: [x, y, terrain, altitude, features, plastic, mushroom, solar, water][] }` | Patches the terrain grid and the exploration map in the query cache (no refetch), refetches markers and sites in view. |
| `world:knowledge-changed` | Players whose union changed (join, leave, kick, dissolve) | `{}` | Refetches terrain, exploration, markers, sites. |
| `world:vision-changed` | Owner and allies when a vision source appears or disappears (settlement founded, captured, abandoned; reconnaissance started or ended; Détection 4 reached) | `{}` | Refetches exploration (`vision_sources`), markers and sightings. |
| `reconnaissance:updated` | Owner | `{ reconnaissance_id, event: 'arrived' \| 'advanced' \| 'returned' \| 'extended' \| 'expired' \| 'lost', coordinates, report_id }` | Refetches reconnaissances and movement capacity; radio. |
| `world:first-contact` | Player | `{ report_id, other: { player_id, name, faction_code }, coordinates }` | Radio. |

## 11. HTTP and API client

| Method | Path | Notes |
| --- | --- | --- |
| `GET` | `/world/terrain` | Per viewer (§6). New field `unknown_index: 255`. |
| `GET` | `/world/exploration` | Adds `vision_sources`, `mapped_count`, `land_count`, `revision`. |
| `GET` | `/world/markers`, `/world/cells`, `/world/sites`, `/world/targets` | Filtered (§6). Markers and targets entries gain `seen_at: number \| null`. |
| `GET` | `/world/sightings` | New (§7). |
| `GET` | `/troop/reconnaissance` | `{ reconnaissances: [{ id, coordinates, troops, arrived_at, expires_at, site: WorldSite \| null, vision_radius }] }`. |
| `POST` | `/troop/reconnaissance/:reconnaissance_id/advance` | `{ destination, troops?, site_stance? }` → `{ movement_id }`. Errors: `reconnaissance:not-found`, `troop:not-enough-troops`, `troop:movement-limit-reached` (subset), `movement:unreachable`, `site:already-visited`, `reconnaissance:same-cell` (own cell without a visible site). |
| `POST` | `/troop/reconnaissance/:reconnaissance_id/return` | `{ location_id? }` → `{ movement_id }`. Errors: `reconnaissance:not-found`, `reconnaissance:invalid-home`. |
| `POST` | `/troop/reconnaissance/:reconnaissance_id/extend` | → `{ reconnaissance }`. |
| `POST` | `/troop/movement`, `/troop/movement/estimate` | New errors `world:cell-unknown`, `reconnaissance:use-actions`. The estimate accepts the reconnaissance cell as origin for the wizard preview of a hop. |
| `GET` | `/communication/report/:id` | `exploration` (and `expedition`) carry `map`; new `contact`. |
| `GET` | `/player/:player_id/profile` | Adds `map_share` (per mille). |

API client: `client.reconnaissance`, `ReconnaissanceError`, fog constants (§2), `UNKNOWN_TERRAIN_INDEX`, `CellState`, `VisionSource`, sightings types, the new events in `packages/api-client/src/events.ts`.

## 12. Web UI

### Map (`apps/web/src/modules/map/`)

- **Terrain** (`relief.ts`, `layers/terrain.tsx`): index 255 decodes to `Terrain.UNKNOWN` (client only); `reliefPixels` paints it in the parchment colour `UNKNOWN_COLOR` (flat paper tone with a faint grain, no grid lines, no hillshade); a known cell next to an unknown one takes its own altitude for the missing neighbour (no false cliff at the fog edge); feature lines (rivers, roads, bridges, dams) skip unknown cells. `patchTerrain(grid, cells)` updates the arrays and the cached relief canvas pixel by pixel on `world:map-revealed`, and rebuilds the feature segments.
- **Cartographié vs En vue**: a 35 % dark wash over known cells outside vision, drawn in the terrain layer's shape (keeps the four Konva layers, commit 82bd028). `useWorldVision()` (new, `hooks.ts`) derives the En vue set from `vision_sources`.
- **Markers** (`layers/markers.tsx`, `markers.ts`): stale settlements desaturated with a dashed outline; own reconnaissances as a scout glyph with its stack size; foreign stacks in view as a small banner in the owner's relation colour.
- **Movements** (`layers/movements.tsx`, `movements.ts`): foreign sightings drawn as neutral tokens along their stretches only, between `enter_at` and `exit_at`; own reconnaissance stays as a dot « En reconnaissance » on its cell.
- **Hover card and drawer** (`hover-card.tsx`, `drawer/cell.tsx`): « Case inconnue » (no terrain line) / « Cartographiée » + « Ville vue il y a 3 j » / « En vue ».
- **Cell menu** (`cell-menu.tsx`): `MapCellContext.explored` becomes `state: CellState`, plus `fromReconnaissance`; rules of §6.
- **Targets** (`drawer/targets.tsx`, `layers/overlay.tsx`): « vue il y a … » on stale entries.
- **Minimap** (`minimap.tsx`): three states (§6).
- **Legend** (`legend.tsx`): « Inconnu · Cartographié · En vue ».
- **Data** (`hooks.ts`): terrain query revalidated by ETag (no `staleTime: Infinity` across knowledge changes), `useWorldSightings` (poll 30 s while the map is mounted), WS listener `modules/map/ws-listener.ts` for the five events.
- The location switcher (`ui/shell/location-switcher.tsx`) lists reconnaissances (« Éclaireurs (12, 40) »); acting from one puts the map in « Avancer vers… » mode: every passable cell offers « Avancer vers… », sites « Explorer le site ».

### Movements panel and send wizard (`apps/web/src/modules/movement/`)

- New tab **« Reconnaissance (N) »** (`list/tabs.tsx`, `list/table.tsx`, new `reconnaissance/{hooks,row,details}.tsx`): cell and terrain, troops, site if any, time left (« Rentre seule dans 17 h »), buttons « Avancer vers… » (map mode, or the wizard with the origin set), « Rentrer » (home picker, nearest city first), « Prolonger ». The details panel adds the vision radius and the last report.
- Cap meter: « dont N en reconnaissance ».
- Send wizard (`send/index.tsx`, `send/actions.ts`, `api/destination.ts`): `DestinationKind` `unexplored` → `unknown`; settlements carry `seen_at`; origin may be a reconnaissance (troops limited to its stack, explore only); the summary of a scout-only explore reads « Vos éclaireurs resteront en reconnaissance sur place (24 h) », a mixed one « Vos troupes rentreront après l'exploration ».

### Elsewhere

- Reports (`modules/communication/report/`): exploration and expedition map block (« 23 cases cartographiées dont 9 sur le trajet · Site repéré : … · Premier contact : … »), `contact` details, translations.
- Objectives (`modules/objective/translations.ts`): `guide_reconnaissance`, `cartographer` « Cartographe » (« cases cartographiées », with the %).
- Profile (`modules/player/profile/`): « Carte : 3,2 % du continent ».
- Errors (`helpers/error-translations.ts`): « Case inconnue : explorez-la d'abord », « Ces éclaireurs ne peuvent qu'avancer ou rentrer », « Reconnaissance introuvable ».

## 13. Migration of the alpha

Migration **`00039_fog_and_reconnaissance`** (`00038` was taken by [`066`](../066-first-steps/spec.md)'s `00038_first_steps`), in one transaction, TypeScript loops over the world in memory:

1. Create `player_map`, `map_sighting`, `player_contact`, `reconnaissance`, `report_exploration`, `report_contact`; add `movement.arrive_at`.
2. For every player: bits of their `exploration_cell` rows; plus the Manhattan disc of radius 4 around each of their cities and radius 2 around each of their outposts (3 when the player has Détection 4); plus the destination cells of their `battle` and `spy` reports as attacker and the origin cells of `battle` reports as defender (relationships already formed stay on the map).
3. Sightings of every settlement on each player's mapped cells (`seen_at` = migration time); `player_contact` rows for their owners (silent).
4. `player_counter` `cells_mapped` = `mapped_count` for human players.
5. Drop `exploration_cell` and `exploration`.

`down` recreates `exploration` / `exploration_cell` from the bitmaps and drops the new tables and column (sightings, contacts and reconnaissances are lost; run it with no reconnaissance in place).

On deploy, explores in flight finish under the new rules; waiting expeditions decide stay or return at resolution. A one-time radio INFO to every player at their next login: « Le brouillard est tombé : seules les terres que vous avez vues restent sur votre carte. Envoyez vos éclaireurs. »

## 14. System players

- `createTroopMovement` skips the `world:cell-unknown` gate for `system_controlled` owners; their AI (016, 025, 058) reads cities, outposts and sites straight from the repositories (`ai-state.ts`) and keeps full knowledge.
- Their explores never stay in reconnaissance and their reveals write their bitmap only (§4).
- Their cities and outposts are seen, sighted and contacted by humans like anyone else's.
- Horde movements (053) appear in sightings with relation `system`.

## Testing

| Area | Tests |
| --- | --- |
| Knowledge value | `MapKnowledge` bit order matches `WorldCellCache`; reveal returns only newly set bits; union; count. |
| Vision | Radii per source (city 3, outpost 2, reconnaissance 1); Détection 4 bonus; Espionnage reveal radius 1 / 2 / 3; allies' sources in the union; En vue ⊂ Cartographié, including after Détection 4 is reached. |
| Reveal command | Signup disc of 4 plus the nearest tier-1 site cell within 15 cells (none beyond 15); new outpost maps radius 2 (3 with Détection 4); reaching Détection 4 maps the outposts' new ring; path cells + disc; radius 0 without a scout; sightings upserted and deleted; first contact once per pair, silent at signup; sites found listed; `cells_mapped` counts new cells only; system players: bits only; `world:map-revealed` to allies. |
| Queries | Terrain masks unknown cells and changes ETag with any member's revision; markers live on En vue, sighting with `seen_at` on Cartographié, nothing on Inconnu; cells answer `known: false`; sites hidden on Inconnu except own private and surfacing; targets limited to known settlements; nothing from a former ally's knowledge leaks after a leave except the copy. |
| Sightings | Stretches timed by step cost; only stretches inside vision; lookahead; concealed and misted movements hidden; origin and destination absent outside stretches. |
| Guilds (056) | Fouilleurs' weekly site reveal maps the sites' cells; accepting « Expédition commandée » maps the site cell for the member; an Ombre-only reconnaissance and an Ombre-only mission are absent from sightings and not targetable below Détection 5, visible from 5, never hidden when mixed; the salvager reveals wreckage only on known crossed cells; tracing a road over an unknown cell → `world:cell-unknown`. |
| Reconnaissance | Scout-only party stays, mixed returns, cargo returns, settlement cell returns, foreign troops on the cell → returns; merge with an existing reconnaissance resets expiry to 24 h; cap counts it; advance whole stack replaces the slot, subset is checked; advance to own site cell takes 10 min; return to nearest city or chosen place; extend resets to now + 24 h; expiry job (extended in between → ignored); `reconnaissance:use-actions`; hop return goes to the nearest city, never founds an outpost; player with no settlement loses the troops. |
| Danger | Attack and spy on a reconnaissance of another faction; incoming attack listed; wiped stack ends the reconnaissance with a vision snapshot; draw keeps it; enemy `base` arrival sends the scouts home; own `base` merges them. |
| Expeditions | Site event resolution: scout-only survivors without haul stay on the site; others return; public site on an Inconnu cell is not an expedition at creation and is listed as found on arrival. |
| Gate | `world:cell-unknown` for every action but `explore` and caravan; `collect` on a known cell; system players exempt. |
| Détection | Origin mapped at creation from effective Détection 2, not when concealed or misted; mapped after battle otherwise. |
| Alliance | Union on read; join emits `world:knowledge-changed`; leave, kick, dissolve copy the union and latest sightings into the departing player; no contact, no counter for copied cells. |
| Objectives | `guide_reconnaissance` with `passed_with`; `cartographer` tiers; trouvaille gated by new cells; `explorations_finished` not counted for an empty hop. |
| Migration | Backfill bits (explored cells, discs of 4 around cities and 2 around outposts, 3 with Détection 4, report cells), sightings, contacts, counters; drop old tables; `down` rebuilds `exploration_cell`. |
| Web | Relief paints unknown cells and patches on reveal; wash outside vision; stale marker style; cell menu per state and from a reconnaissance; destination preview `unknown` and `seen_at`; minimap three states; Reconnaissance tab rows and actions; report map block; WS listener patches the caches. |

## Files

| Area | Path |
| --- | --- |
| Domain (new) | `apps/server/src/core/world/fog/{constant,knowledge,vision,sighting,cell-state}.ts`, `apps/server/src/core/troop/reconnaissance/{entity,service,error}.ts` |
| Domain (changed) | `apps/server/src/core/world/error.ts` (`CELL_UNKNOWN`), `core/world/exploration/entity.ts` (removed), `core/troop/movement/entity.ts` (`arrive_at`), `core/troop/service.ts`, `core/objective/{counter,condition}.ts`, `core/objective/constant/{guide,achievement}.ts`, `core/communication/value/report-type.ts` (`contact`), `core/events.ts` |
| Commands (new) | `apps/server/src/app/command/map/{reveal,sightings,alliance}.ts`, `apps/server/src/app/command/troop/reconnaissance/{arrive,advance,return,extend,expire,hooks}.ts` |
| Commands (changed) | `app/command/troop/movement/finish/{explore,spy,base}.ts`, `app/command/troop/movement/{create,shared}.ts`, `app/command/expedition/{arrive,finish}.ts`, `app/command/player/bootstrap.ts`, `app/command/city/settle.ts`, `app/command/combat/apply-battle-outcomes.ts`, `app/command/alliance/{depart,answer-invitation,answer-application}.ts`, `app/command/guild/{trigger,params,exclusive,board}.ts` (job acceptance in `board.ts`; weekly site reveal and road tracing in `exclusive.ts`), `app/command/troop/movement/finish/collect.ts` (salvager wreckage on known cells only), `app/command/troop/movement/attack-target.ts` (Ombre-only stacks ignored below Détection 5), `app/command/relic/apply-effects.ts`, `app/command/outpost/abandon.ts` (058), `app/command/technology/finish-research.ts` (Détection 4 maps the outposts' widened ring), `app/service.ts` (`getMovementCapacity`; `getExploredCellIds` and `getCellsAround` removed) |
| Queries | New `app/query/world/{knowledge,sightings}.ts`, `app/query/troop/reconnaissance/list.ts`; changed `app/query/world/{terrain,exploration,markers,get-cells,settlements,sites,targets,wreckage}.ts`, `app/query/troop/movement/capacity.ts`, `app/query/player/profile.ts`, `app/query/player/system/ai-state.ts`, `app/query/objective/state.ts`, `app/query/communication/report/get.ts` |
| Jobs | `apps/server/src/adapter/job-queue/reconnaissance/expire.ts`, `adapter/job-queue/{job-queue,register-workers}.ts`, `app/port/job-queue.ts` |
| Persistence | `apps/server/src/adapter/database/migrations/000NN_fog_and_reconnaissance.ts`, `adapter/database/types.ts`, new `adapter/database/repository/{map-knowledge,reconnaissance,report-exploration}.ts`, changed `repository/{movement,cell-wreckage,index}.ts` (`exploration.ts` removed), `app/port/repository/{map-knowledge,reconnaissance,generic}.ts` |
| HTTP | `apps/server/src/web/handler/world/{terrain,exploration,markers,get-cells,sites,targets}.ts`, new `web/handler/world/sightings.ts`, new `web/handler/troop/reconnaissance/index.ts`, `web/router.ts`, `web/ws.ts`, `app/event-bus.ts` |
| API client | `packages/api-client/src/endpoints/world/{terrain,exploration,markers,get-cells,targets,sightings}.ts`, new `packages/api-client/src/endpoints/reconnaissance/*`, `packages/api-client/src/{index,events}.ts`, `endpoints/communication/report/get.ts`, `endpoints/player/profile.ts` |
| Web | `apps/web/src/modules/map/{relief,hooks,page,cell-menu,hover-card,minimap,legend,markers,movements,overlays}.ts(x)`, `map/layers/{terrain,markers,movements,overlay}.tsx`, `map/drawer/{cell,targets}.tsx`, new `map/ws-listener.ts`; `apps/web/src/modules/movement/{page,translations}.tsx`, `movement/list/{tabs,table}.tsx`, new `movement/reconnaissance/{hooks,row,details}.tsx`, `movement/send/{index,actions}.tsx`, `movement/api/destination.ts`; `apps/web/src/ui/shell/location-switcher.tsx`; `apps/web/src/modules/communication/report/{details,translations}.ts(x)` and a new `contact-details.tsx`; `apps/web/src/modules/objective/translations.ts`; `apps/web/src/modules/player/profile/*`; `apps/web/src/helpers/error-translations.ts` |
| Tests | `core/world/fog/*.spec.ts`, `core/troop/reconnaissance/service.spec.ts`, `app/command/map/reveal.spec.ts`, `app/command/troop/reconnaissance/lifecycle.spec.ts` on a new `app/test-support/map-world.ts`, `app/query/world/fog.spec.ts`, `adapter/database/repository/map-knowledge.spec.ts` (migration up / down), updated `finish/explore.spec.ts`, `app/saga/finish/explore.spec.ts`, `create-expedition.spec.ts`, `expedition-world.ts` (no more `getExploredCellIds` spy), handler specs of `web/handler/world/*`; web tests next to each changed module |
| Docs | `CONTEXT.md`, [`specs/README.md`](../README.md) |

## Updates to other specs

On implementation, add a « Fog and reconnaissance (slice 064) » section or line to:

| Spec | Update |
| --- | --- |
| [`005`](../005-world-grid-visibility/spec.md) | Terrain and settlements are no longer public; knowledge is a per-player bitmap; three cell states. |
| [`010`](../010-troop-movement-combat/spec.md) | Explore reveals path + disc; scout-only parties stay in reconnaissance; hop return trips go to the nearest own city; `world:cell-unknown`. |
| [`012`](../012-communication-reports/spec.md) | `report_exploration`, `contact` report type. |
| [`016`](../016-system-controlled-players/spec.md) / [`058`](../058-smarter-ai-players/spec.md) | System players ignore the fog; their explores never stay. |
| [`017`](../017-realtime-websocket/spec.md) | The five new events. |
| [`024`](../024-player-combat-pvp/spec.md) | Reconnaissances are field stacks; battle hooks (vision snapshot, end of reconnaissance, defender maps the origin). |
| [`028`](../028-command-center-shelter/spec.md) | Reconnaissances count toward the movement cap. |
| [`030`](../030-intelligence/spec.md) | Détection 4: +1 settlement vision; Espionnage 3 / 6: +1 scout reveal radius; origin cell mapped from Détection 2. |
| [`033`](../033-alliances/spec.md) | Shared map on read; knowledge kept on leave, kick, dissolve. |
| [`044`](../044-world-map-revamp/spec.md) | « Fog » row rewritten (three states, parchment); markers `seen_at`; targets limited to known settlements; minimap; cell menu per state. |
| [`045`](../045-movements-revamp/spec.md) | « Reconnaissance » tab; wizard origin from a reconnaissance; destination `unknown` and `seen_at`. |
| [`048`](../048-battle-wreckage/spec.md) | « Explored » means Cartographié; `revealWreckage` called by `revealCells`. |
| [`049`](../049-exploration-sites-events/spec.md) | Public sites hidden on Inconnu cells (the « regardless of fog » rule is gone); expedition only for a site on a known cell; stay after resolution; trouvaille needs 3 new cells. |
| [`050`](../050-relics/spec.md) | Reveal powers go through `revealCells`; surfacing sites stay public. |
| [`052`](../052-quests-and-achievements/spec.md) | Counters `cells_mapped`, `reconnaissance_hops`, `first_contacts`; achievement `cartographer` (26 achievements); Guide step `guide_reconnaissance` (26 steps). |
| [`053`](../053-world-events/spec.md) | Regions and points stay public over the fog; misted movements absent from sightings. |
| [`054`](../054-player-profiles/spec.md) | `map_share` on profiles. |
| [`055`](../055-world-generation/spec.md) | Terrain endpoint per viewer, unknown index 255, no immutable cache. |
| [`056`](../056-guilds/spec.md) | « Repérage » and the Fouilleurs' weekly site reveal through `revealCells`; accepting a job (« Expédition commandée » included) maps its target cell; Ombre-only reconnaissances and missions hidden below Détection 5; the salvager reveals wreckage on known cells only; roads can only be traced over known cells. |
| [`057`](../057-game-shell/spec.md) | Location switcher lists reconnaissances; radio lines. |
| [`060`](../060-terraforming/spec.md) | Improvements shown on known cells. |
| [`066`](../066-first-steps/spec.md) | One sentence on the fog in tutorial step 2 « Le monde » (`apps/web/src/modules/onboarding/tutorial/steps.ts`); the new Guide step shifts no dock reveal (conditions use step codes; if `guide_reconnaissance` links to the map, it needs no `GUIDE_STEP_DOCK_LINK` entry). |

## Out of scope

- Spying, settling or attacking **from** a reconnaissance (only « Avancer vers… » and « Rentrer »).
- Vision from moving own troops (only reconnaissances, cities and outposts see).
- A map-share ranking (034) and map trading between non-allied players.
- Auto-routing chains of hops (« Explorer jusqu'à … »).
- A warning before a reconnaissance expires.

## UI consistency (slice 067)

Interaction with 067: coordinates links centre the world on any cell and open its cell detail; the map shows what the viewer knows of it.

## Implementation notes

### What was built

- **Domain** (`core/world/fog/`): `MapKnowledge` (20 000-byte bitmap, index `(y − 1) × 400 + (x − 1)`, LSB first, the `WorldCellCache` order), Manhattan discs and vision (`vision.ts`), radii and `cellState` in `constant.ts` (city vision 3, outpost 2, reconnaissance 1, +1 settlement vision at Détection 4, signup disc 4, new outpost disc 2 or 3 with Détection 4, Espionnage 3 / 6 widen the scout reveal), `visibleStretches` (`sighting.ts`), report map types (`report.ts`). Field posts in `core/troop/post/` (`FieldPost`, `FieldPostService`, `FieldPostError`), named for 068 from the start.
- **Port and adapters**: `app/port/fog.ts` (`FogPort`: `viewer`, `knowledgeKey`, `knownCells`, `reveal`, the settlement, Détection, battle and alliance hooks, `stay`, `returnHome`, `hidesStack`…), `adapter/fog/engine.ts` (the game) and `adapter/fog/neutral.ts` (specs that do not test the fog: everything known and in view). `revealCells` lives in `app/command/map/reveal.ts` with sightings (`sightings.ts`) and the alliance copy (`alliance.ts`).
- **Every source of knowledge** reveals through the port: signup (disc 4 and the nearest tier-1 site within 15 cells, silent), settling and captures, new outposts, Détection 4, explore (path + disc, radius 0 without a scout), spy, incoming attacks from effective Détection 2, battles, expeditions, relic powers, guilds (Fouilleurs' weekly reveal, accepted jobs including « Expédition commandée »). The salvager reveals wreckage on known cells only; roads are refused over unknown cells (`world:cell-unknown`).
- **Queries filtered per viewer** (`app/query/world/knowledge.ts` builds the viewer: union of the members' bitmaps, En vue computed on read from the members' vision sources, sightings union): terrain, exploration, markers, cells, sites, targets, wreckage. System players get `knowledge: null` (everything).
- **Sightings** (`app/query/world/sightings.ts`): one snapshot of in-flight movements and field stacks per process every 5 s, intersected per request with the viewer's vision; concealed and misted movements, members' troops and Ombre-only stacks or missions below Détection 5 are left out.
- **Reconnaissances**: `app/command/troop/post/{stay,actions,shared}.ts`, job `field-post.expire` (`adapter/job-queue/troop/field-post-expire.ts`), `GET /troop/post`, `POST /troop/post/:post_id/{advance,return,extend}`; they hold a movement slot (`getMovementCapacity` returns `posts`).
- **Objectives**: `guide_reconnaissance` « Pousser plus loin » after `guide_explore` (`passed_with: 'guide_site'`), achievement `cartographer` (1 000 / 5 000 / 20 000 cells).
- **Web**: relief with a parchment colour for Inconnu cells and `patchTerrain` on `world:map-revealed`; a 35 % wash on Cartographié cells outside vision (main map and minimap, one cached 400 × 400 canvas); remembered settlements faded with a dashed outline; foreign stacks as pennants and own reconnaissances as an eye in the scene layer; sighted movements along their stretches in the movements layer; hover card, cell drawer and cell menu per state; « Avancer vers… » mode (`from=<post id>` in the URL) from the movements tab or the location switcher; « Reconnaissance (N) » tab with « Avancer vers… », « Rentrer » (`ConfirmButton`) and « Prolonger »; « dont N en reconnaissance » on the cap meter; report map block and « Premier contact » details; profile « Carte : x,x % du continent »; WS listener `modules/map/ws-listener.ts` for the five events; the tutorial world step mentions the fog; the « Le brouillard est tombé » radio line.

### Migration `00039_fog_and_reconnaissance`

Self-contained (no app import), in the migrator's transaction. Up creates the tables, fills `movement.arrive_at` from the pending `troop.movement.finish` pg-boss jobs, builds every player's bitmap in memory (explored cells, discs of 4 around cities and 2 around outposts, 3 with Détection 4, battle and spy report cells), writes sightings of foreign settlements on mapped cells, silent contacts for human players, `cells_mapped` counters and `fog_notice = true` for human players, then drops `exploration_cell` and `exploration`. Down rebuilds both tables from the bitmaps, then drops what up created (sightings, contacts, posts and report map blocks are lost).

Tested on a copy of the local database (`createdb -T eoneom`): up, down, up again, the explored pairs found again after the round trip. On a synthetic alpha-sized set (200 players, 79 500 explored cells, 403 cities, 600 outposts, 6 000 reports): up about 0.3 s of SQL (0.85 s with the process start), down 1.75 s, up again 0.86 s; 112 927 bits mapped; `player_map` 376 kB.

### Performance (local, medians)

| Endpoint | Time |
| --- | --- |
| `GET /world/terrain`, ETag match (304) | 1.6 ms |
| `GET /world/terrain`, miss (mask + JSON + gzip, 640 kB → 5 kB) | 6.0 ms |
| `GET /world/markers` 100 × 100 / whole world | 5.2 ms / 4.8 ms |
| `GET /world/exploration` | 4.0 ms |
| `GET /world/sightings` with 1 000 movements in flight, cold / warm snapshot | 11 ms / 3.4 ms |

Terrain documents are kept in an LRU of 256 keyed by `seed:generator:roads:knowledge key`; the knowledge key changes with any member's `player_map.revision` and with the membership.

### Deviations

- **068 naming from the start**: `field_post` (`kind = 'reconnaissance'`, `stance = 'hold'` only), `FieldPostService` in `core/troop/post/`, routes `/troop/post/*` and `client.troop.{listPosts,advancePost,returnPost,extendPost}` instead of `client.reconnaissance`, errors `post:not-found`, `post:same-cell`, `post:use-actions`, `post:invalid-home` (`FieldPostError`) instead of `ReconnaissanceError`, event `field-post:updated`, job `field-post.expire`, constants `FIELD_POST_*`. Cargo columns are `double precision`.
- `cellState` lives in `core/world/fog/constant.ts` (no `cell-state.ts`).
- The alpha notice is a `player_map.fog_notice` flag set by the migration; the client shows the radio line once per browser (local storage), the flag is never cleared server-side.
- `world:map-revealed` carries base coefficients; terraformed bonuses arrive with the next `GET /world/exploration`.
- The wreckage repository lists every visible wreck; the query filters it by knowledge.
- A `collect` to an unknown cell is refused by the general gate with `world:cell-unknown`.
- `GET /world/terrain` no longer accepts the `?key` immutable cache: `private, no-cache` with an ETag.
- `GET /world/cells` renames the cell flag `explored` to `known`; an Inconnu cell answers its coordinates only.
- No signup radio for the starting site (the reveal is silent).
- Web: no client-side `Terrain.UNKNOWN`: `unknown_index` (255) is kept on the grid and `cellTerrain` returns `undefined` for those cells; `patchTerrain` returns a new grid, so the relief canvas is rebuilt whole (a few ms) rather than patched pixel by pixel; grid lines are still drawn over parchment at close zoom; sighted tokens are neutral grey with a ring in the relation colour.
- Web: « Avancer vers… » goes through the map mode and sends the whole stack; the send wizard does not take a reconnaissance as its origin, and there is no reconnaissance details panel (vision radius, last report). The contact details sit in `report/map-details.tsx`. The targets overlay layer has no stale badge; the targets list shows « vu il y a … ».

### Risks for the live deploy

- The migration runs inside the deploy's migrator transaction and reads every player, city, outpost and report in memory: well under a second of SQL at the alpha's size, but `ALTER TABLE movement` holds an exclusive lock on `movement` until it commits.
- Movements in flight without a pending finish job keep `arrive_at` null and are never sighted until they land.
- Existing players' maps shrink to their explored cells, the discs around their places and their report cells: the radio line tells them why.

## Territory (slice 065)

Territory follows settlement visibility: a claimed cell shows on the map, in `/world/cells` and in `crosses_foreign_territory` only when the viewer may see the settlement claiming it; the building ban is enforced server-side regardless. Exploration, expeditions and reconnaissances go to, cross and stay on foreign land. Territory gives no vision. See [`065`](../065-territory/spec.md).

## Halte, redirection et interception (slice 068)

`reconnaissance` is generalized into `field_post` (kinds `reconnaissance` and `halt`, stances `hold`, `ambush`, `intercept`); `post:use-actions` is removed and the reconnaissance routes live under `/troop/post/*`; the « Reconnaissance » tab becomes « Sur le terrain »; `visibleStretches` uses `MovementTimeline`; sighted stacks carry `stance`, ambushes hidden below Détection 3 except on the viewer's or an ally's territory (Ombre-only posts still hidden below Détection 5); halts are vision sources (radius 1 with a scout, else 0). See [`068`](../068-halt-and-interception/spec.md).

## Occupation, milice et révolte (slice 070)

An occupation garrison sees with radius 1; the place's disc is mapped for the occupier at the start. See [`070`](../070-occupation/spec.md).

## Nuages mobiles (slice 071)

Mist checks (sightings, Détection mapping at creation) use the cloud's position at the instant of the read: a movement misted a moment ago may show once the mist has drifted off its cell, and the reverse. See [`071`](../071-drifting-weather/spec.md).

## Trouées (slice 076)

Inside an open Trouée of a mist, `isMisted` is false: spy tier, markers, sightings and passage behave as outside the mist. See [`076`](../076-favourable-weather-and-seeding/spec.md).

<!-- specs-index:later-slices:start -->
## Later slices

_Generated by `yarn specs:index` from the « Updates to other specs » table of each slice below: do not edit._

- [066 — First steps: a short tutorial and a dock that grows with the colony](../066-first-steps/spec.md): If it ships first: one extra sentence in tutorial step 2 (§5.2); its new Guide step does not shift any reveal (conditions use step codes).
<!-- specs-index:later-slices:end -->
