# Slice 065 — Territory: land claimed around cities and outposts

**Status**: Implemented on `main` (slice 065): migration `00041_territory` (`claimed_since` on cities and outposts, `territory_cell`, `report_territory_passage`, `report_rebase`; the alpha's cities and permanent outposts claim their land in the migration itself), the `TerritoryPort` behind every settlement change, the building ban at creation, arrival, « Rendre permanent » and settle, passage alerts (`territory.passage` jobs, report, radio), `GET /world/territory`, `territory` on `/world/cells`, `crosses_foreign_territory` on the estimate, `POST /admin/territory/rebuild`, the AI's `claimed_by_other`, `territory_peak` / `landholder`, and the web « Territoires » layer. See [Implementation notes](#implementation-notes).

**Index**: Territory: land claimed around cities and outposts

## Summary

Today a settlement holds exactly one cell: anyone may set up a camp or found a city right next to another player's city. This slice gives every player a **territory** (« Territoire »): the cells around their cities and permanent outposts.

- **Fixed size**: a city claims every cell within **3** (Manhattan distance) of its cell, a permanent outpost within **1**. A temporary camp (« camp temporaire ») claims **nothing**, not even its own cell: it is only troops stationed on a cell. Buildings and technologies never change it.
- **Building ban**: nobody but the owner can set up a camp, found an outpost or a city on a cell of someone else's territory: not allies, not AI players. The server checks when the movement is created and again when it arrives, and again when a camp is made permanent or settled into a city. Every other movement, exploration and scout watches (064) included, goes anywhere. The map and the send wizard grey the action out with the reason.
- **First come keeps the cell**: a cell that is already claimed stays with its owner. A new settlement claims only free cells, so its territory may come out smaller than the full disc. When a settlement disappears, its cells go to the other settlement covering them, or become free.
- **Passage alerts**: when another player's **attack** or **spy** movement crosses a player's territory and the owner has **Détection ≥ 1**, the owner gets a report and a radio alert **when the movement enters the territory**: the moving player's name, the action (attack or spy), the time, and a « Voir sur la carte » button while the movement is still visible on their land. Nothing else: no destination, no troops, no list of cells.
- **Map**: a « Territoires » layer draws borders coloured by relation, with « Territoire de [TAG] Joueur » in the hover card.

Territory is stored as a table of claimed cells (`territory_cell`). It is updated every time a city or permanent outpost appears, changes owner or disappears, and when a camp is made permanent. On the live alpha, the table is filled from the existing cities and permanent outposts.

**Depends on**: [`005`](../005-world-grid-visibility/spec.md) (grid), [`006`](../006-city-lifecycle-gathering/spec.md) (city founding, first city), [`010`](../010-troop-movement-combat/spec.md) (movements, `base`), [`011`](../011-outposts/spec.md) (outposts, camps, abandon), [`012`](../012-communication-reports/spec.md) (reports), [`016`](../016-system-controlled-players/spec.md) / [`058`](../058-smarter-ai-players/spec.md) (AI players), [`017`](../017-realtime-websocket/spec.md) (WebSocket), [`018`](../018-app-composition-jobs/spec.md) (jobs), [`024`](../024-player-combat-pvp/spec.md) (captures), [`030`](../030-intelligence/spec.md) (Détection, incoming attacks), [`033`](../033-alliances/spec.md) (alliance tag, relation), [`044`](../044-world-map-revamp/spec.md) / [`057`](../057-game-shell/spec.md) (map, radio), [`045`](../045-movements-revamp/spec.md) (send wizard), [`053`](../053-world-events/spec.md) (mist, hordes), [`055`](../055-world-generation/spec.md) (paths), [`064`](../064-fog-and-reconnaissance/spec.md) (visibility of settlements, specified at the same time).

## Decisions (locked)

The owner's request and review answers (2026-12-03, marked « review »), followed by the choices made in this spec where they left things open.

| Topic | Decision |
| --- | --- |
| Size | **Fixed**: city radius **3**, permanent outpost radius **1** (owner). Nothing makes it grow. |
| Temporary camps (review) | A temporary camp claims **no territory at all**, not even its own cell: it is only troops stationed on a cell. Its claim starts when it is made permanent; a city settled from it claims from its founding. Rationale: a claiming camp would complicate exploration, which territory must never block. |
| Distance | **Manhattan** (`|dx| + |dy|`), the distance already used for the revealed areas of expeditions and relics (`discCellIds`), the journal and relic transfer distances and city spawn spacing. A city claims a diamond of **25** cells, a permanent outpost a cross of **5**. |
| Building ban | Nobody but the territory's owner may found a camp (`base` to an empty cell), an outpost or a city on a claimed cell. This includes allies and system players (owner). New error `territory:cell-claimed`, checked when the movement is created, on arrival, and when a camp is made permanent or settled into a city (its cell may have been claimed since it was set up). Nothing else is banned: exploration, expeditions and scout watches (064) are allowed on foreign territory. |
| `base` arriving on land claimed in the meantime | The troops **turn back** to their nearest own city with a `rebase` report stating the reason, as the outpost cap does today. |
| Overlaps | **First come keeps the cell**. The seat of a city or permanent outpost always belongs to it. A cell covered by several settlements belongs to the one that has claimed it longest. Cells overlapping between two of the player's own settlements are fine. |
| Settlement gone | Its cells go to the next settlement covering them, by the same rule, or become free. A capture hands the whole territory to the new owner. |
| Existing alpha data (review) | **Kept**: no settlement is deleted, no world reset. The table is filled from the existing cities and permanent outposts with the ordinary claim rule; there are no disputed cells in the alpha, so there is no special backfill logic. |
| Alerts | Only **hostile** movements: `attack` and `spy` (owner). One alert per movement per territory owner, sent **when the movement enters** the territory. |
| Détection threshold (review) | Aligned with incoming attacks (030, nothing at level 0): passage alerts need the owner's **Détection ≥ 1**. At level 0 there is no alert at all. |
| Alert content (review) | **Minimal**: the **moving player's name** (`[TAG] Joueur`), the **action** (« Attaque » / « Espionnage »), the entry time, and a « Voir sur la carte » button that centres the map on the movement while it is still visible on the owner's territory. No origin, no destination, no composition or troop count, no list of cells. Higher Détection levels add nothing to the alert; any further detail comes only from what the map already shows under 064's vision and sighting rules. |
| No duplicates with 030 | A movement aimed at one of the owner's own cities, outposts or stationed troops does not raise a passage alert for that owner: attacks are already incoming attacks, and spies are never announced in advance (030). |
| Allies (review) | Movements of the owner's current alliance members never raise an alert, attacks and spies alike. |
| Wizard note (spec) | The send wizard never names a territory owner: for an `attack` or `spy` whose path crosses a visible foreign territory it says only « Ce trajet traverse un territoire étranger ». |
| System players | They have territory and respect the ban. Nothing is generated for them as owners (no human reads it). Their attacks and spies alert human owners like anyone's. |
| Storage | **Materialized** `territory_cell` table, one row per claimed cell, kept up to date by every settlement change. |
| Map | A « Territoires » layer, **on by default**: borders by relation, light fill, hover line. Borders follow the visibility of the settlements that claim them (064). |

## Vocabulary (to add to `CONTEXT.md` on implementation)

| Term | Meaning |
| --- | --- |
| **Territory** (*territoire*) | The cells a player claims through their cities and permanent outposts. |
| **Claim radius** (*rayon de territoire*) | The Manhattan distance a settlement claims around its cell: 3 (city), 1 (permanent outpost). A temporary camp has none: it claims nothing. |
| **Claimed cell** (*case revendiquée*) | A cell of someone's territory: one row of `territory_cell`. |
| **Seat** (*siège*) | The cell a city or permanent outpost stands on. It always claims its own seat. |
| **Claim time** (`claimed_since`) | When a city or permanent outpost started claiming. It decides who keeps a cell covered by several settlements. Null for a temporary camp. |
| **Passage** (*passage*) | A hostile movement of another player whose path crosses a territory. |
| **Passage alert** (*alerte de passage*) | The report and radio message the territory owner (Détection ≥ 1) gets when a passage enters their land: the mover, the action, the time and a « Voir sur la carte » button. |

## 1. Claim rules

### Radius and shape

| Settlement | Radius | Cells (full shape) |
| --- | --- | --- |
| City | 3 | 25 |
| Permanent outpost | 1 | 5 |
| Temporary camp | — | 0: it claims nothing, not even its seat |

- Constants live in one file, `core/territory/constant.ts` (`TERRITORY_RADIUS = { city: 3, permanent_outpost: 1 }`; temporary outposts have no entry and never appear in `territory_cell`). The API client exports them for the web.
- Why camps claim nothing (owner decision): a camp is a few troops stationed on a cell, set up and emptied freely. Giving it land would let any party fence off cells and complicate exploration; territory only exists once a player commits to a permanent outpost or a city.
- A cell is covered when `|x − x_seat| + |y − y_seat| ≤ radius`, clipped to the world (`1..WORLD_SIZE`). **Terrain does not matter**: sea, lake and peak cells are claimed like any other, so borders stay regular and claim rules stay simple (nobody builds on those terrains anyway, 055).
- Why Manhattan: the areas revealed by expeditions and relics (`discCellIds` in `app/command/expedition/finish.ts` and `app/command/relic/apply-effects.ts`) are Manhattan discs, and so are the distances players read in the journal and relic transfers. Paths (055) are 8-neighbour, but no disc uses their octile distance. The Chebyshev rules of the AI and of site placement (no settlement 8-adjacent, no city within 2 of a site) are spacing rules, not areas, and stay as they are.

### Who owns a cell

The owner of a cell is a pure function of the settlements around it (`TerritoryService.claimantOf`):

Only cities and permanent outposts take part; temporary camps are ignored.

1. **Seat**: a cell holding a city or a permanent outpost belongs to that settlement.
2. **Otherwise**, among the settlements whose radius covers it, the one with the **earliest `claimed_since`** wins. Ties are broken by the shortest distance to the seat, then city before outpost, then the smallest id.
3. No settlement covers it: the cell is **free**.

`claimed_since` is a new column on `city` (not null) and `outpost` (null while the outpost is temporary):

| Event | `claimed_since` |
| --- | --- |
| Camp set up (`base` arrival on an empty cell) | Null: a camp claims nothing. |
| Camp made permanent (`PUT /outpost/permanent`) | Time of the change: the claim starts now. |
| City founded from a camp (`citySettle`) or first city (`bootstrapPlayer`) | Founding time. |
| Capture of a city or permanent outpost (024) | **Unchanged**: the new owner takes over the old claim. |
| Existing rows (migration) | Migration time for cities and permanent outposts, null for temporary camps (§7). |

This gives the « first come keeps the cell » rule without special cases:

- A new settlement has the latest claim time, so it never takes a cell another settlement already covers. Cells of its disc that are already claimed stay with their owner.
- When a settlement disappears, its cells go to the next settlement covering them (the next oldest claim), or become free.
- A camp turned permanent claims only the free cells of its cross, and only if its own seat is free or already its owner's (§2): its claim time is the time of the change.
- A seat never ends up inside an older foreign claim: a camp cannot be set up on foreign land, and a camp whose cell was claimed by someone else after it was set up can be neither made permanent nor settled (§2).
- The table can always be rebuilt from the settlements (`rebuildTerritory`) and gives the same result. The admin action and the migration backfill rely on that (§7).

### When the table changes

Each change below recomputes the cells covered by the settlement, before and after the change, **in the transaction of the change** (`recomputeTerritory({ cells })`): it loads the settlements that can cover those cells (cities within 3, permanent outposts within 1), applies the rule and inserts, updates or deletes the rows. Writes take a transaction-level advisory lock (`pg_advisory_xact_lock` on a fixed territory key), so two foundings in the same area run one after the other. The ban checks on arrival, on « Rendre permanent » and on settling run after taking that lock.

| Change | Where |
| --- | --- |
| Camp made permanent (the claim starts) | `app/command/outpost/set-permanent.ts` |
| Camp settled into a city (temporary outpost deleted, city created on the same seat) | `app/command/city/settle.ts`, one recompute after both writes (only the new city's diamond changes: the camp claimed nothing) |
| Permanent outpost abandoned | `app/command/outpost/abandon.ts` |
| City or permanent outpost captured (owner changes) | `apply-battle-outcomes.ts`: the rows of that settlement get the new `player_id`, and nothing else moves |
| First city of a new player (human or system) | `bootstrapPlayer` |

Setting up, emptying, abandoning or destroying a **temporary camp** never touches the table (`finish/base.ts`, `outpost_to_delete` in `create.ts`, `destroyed_temp_outpost` in `apply-battle-outcomes.ts` are unchanged).

After the commit, `world:territory-updated` is broadcast with the bounds of the recomputed cells (§6), and the passages of moving hostile movements are rescheduled for those cells (§4).

## 2. Building ban

### Rule

A player may not **create a settlement** on a cell claimed by **another player**. Settling inside one's own territory is allowed, for example a camp inside one's own city's diamond.

| Action | Check |
| --- | --- |
| `base` to a cell with no own city or outpost (it would set up a camp) | At creation (`createTroopMovement`, next to the public-site and terrain checks): the cell is claimed by another player → `territory:cell-claimed`. |
| Same movement, on arrival | `finishTroopBaseMovement` checks again before building the camp. The saga `sagaFinishBase` catches `territory:cell-claimed` like `outpost:limit-reached`: the troops turn back to their nearest own city (`rebaseTroopMovement`, a `base` return trip under « Retours »), with a `rebase` report whose reason is `territory_claimed` and that names the claimant (§5). Cargo rides home with them. |
| `base` to an own city or outpost (stationing) | No check: the troops join the player's own settlement. |
| Camp made permanent (`PUT /outpost/permanent`) | `territory:cell-claimed` when the camp's cell is **claimed by another player**. A camp claims nothing, so a city or permanent outpost founded nearby after it was set up may have claimed its cell; the camp keeps working as a camp but cannot become permanent there. Otherwise the claim starts and only free cells of the cross are added. |
| City founded from a camp (`citySettle`) | `territory:cell-claimed` when the camp's cell is **claimed by another player**, for the same reason. |
| First city of a new player | `AppService.selectCityFirstCell` skips claimed cells. It first looks for a livable cell whose whole 25-cell diamond is free (up to 200 random draws), then accepts any free livable cell. The Harrow spawn distance rule stays. |

- « Another player » means everyone else: allies, same-faction players, system players.
- Movements of other kinds (`explore`, expeditions, `collect`, `transport`, `attack`, `spy`, `caravan`, routes…) may go anywhere as before. Territory does not block movement, and scouts may stay « En reconnaissance » (064) on a foreign claimed cell like on any other cell without a settlement.
- A `base` sent to a cell where someone else's camp appeared in the meantime behaves as today (the camp claims nothing); it turns back only when the cell lies in another player's territory.

### Error

| Code | HTTP | FR copy |
| --- | --- | --- |
| `territory:cell-claimed` | 400 | « Cette case appartient au territoire d'un autre joueur : impossible de s'y établir. » |

The error never names the claimant, so it reveals nothing about settlements the player cannot see (064). The web greys the action out beforehand with the owner's name when it knows the territory (§6).

## 3. Interaction with other features

| Feature | Rule |
| --- | --- |
| Exploration and reconnaissance ([`064`](../064-fog-and-reconnaissance/spec.md)) | `explore`, hops and expeditions may target or cross foreign territory, and a scout watch may stay on a foreign claimed cell (064's own rule still sends scouts home from a cell holding a settlement or another player's troops, a camp included). Territory never refuses them and raises no alert for them (not hostile). |
| Sites of interest ([`049`](../049-exploration-sites-events/spec.md)) | Public sites inside a territory stay open to everyone's expeditions. Site placement does not look at territory, so a new site may spawn inside one. Camps on public sites stay refused (`site:cell-has-site`). |
| Relics ([`050`](../050-relics/spec.md)) | Dig and surfacing sites inside a territory are reachable by anyone. No change. |
| Terraforming ([`060`](../060-terraforming/spec.md)) | Improvements belong to the cell, not the territory. `terraform` convoys are not hostile: no alert. |
| Resource routes ([`061`](../061-resource-routes/spec.md)) | Trips are transports: no alert, no block. |
| Wreckage ([`048`](../048-battle-wreckage/spec.md)) | « Récupérer » works anywhere, no alert (not hostile). |
| World events ([`053`](../053-world-events/spec.md)) | Hordes never raise passage alerts (they target every city and are announced by the event itself). Mist hides passages as it hides incoming attacks (§4). Caravans and convoy stashes may stand inside a territory. |
| Guild roads ([`056`](../056-guilds/spec.md)) | May be laid across territory. No change. |
| Rankings ([`034`](../034-rankings/spec.md)) | No new category. |
| Profiles ([`054`](../054-player-profiles/spec.md)) | The identity block shows « Territoire : N cases », next to the city count. It is a total: it adds nothing the map does not already show, and lists no settlement. |
| Objectives ([`052`](../052-quests-and-achievements/spec.md)) | New stored counter `territory_peak`: raised to the player's territory size (claimed cells of cities and permanent outposts; camps add nothing) whenever it exceeds the stored value, so it never drops. New public achievement `landholder` « Seigneur des terres » on it: bronze **50**, silver **150**, gold **300** cells. No Guide step. |

## 4. Passage alerts

### What counts as a passage

A movement raises a passage alert for a territory owner when all of these hold:

| Condition | Note |
| --- | --- |
| Action is `attack` or `spy` | Other actions are never alerted. `explore` and expeditions, `base` (camps, stationing, every return trip), `transport` (route trips included), `reinforce`, `support`, `collect`, `exchange`, `caravan` and `terraform` are not hostile. |
| The mover is not the owner, nor a member of the owner's current alliance | Alliance read when the alert is sent. |
| The owner is a human player | System owners are skipped: nothing is scheduled for them. |
| The owner's **Détection** technology is at level **≥ 1** when the alert is due | Same threshold as incoming attacks (030, nothing at level 0). Read at run time, so a level researched while the movement travels counts. Relic detection bonuses (050) apply to the holding city's incoming attacks only, not to passages. |
| The movement is not a horde (`world_event_id` null) and not concealed (`concealed`, relic « Nuit sans étoiles ») | Same as incoming attacks. |
| Its destination is not one of the owner's cities, outposts or stationed troops | Those are incoming attacks (030, Détection-gated). A spy aimed at the owner stays secret, as 030 requires. |
| Its stored path (055) has at least one cell claimed by the owner, the origin cell excluded | The path ending inside the territory counts (for example an attack on another player's field stack standing in it). A diagonal step that grazes the corner of a diamond without stepping on a claimed cell is not a crossing. Movements without a path (older than 055) are ignored. |
| Spy movement made only of « Ombre » (`shadows.shade`, 056) | Alerted only when the owner's Détection is ≥ 5, the threshold at which Ombres become visible. |

### When the alert fires

The alert is sent **when the movement enters the territory**, not when it leaves home:

- A passage is something the owner's people **see happen** on their land. Warning at departure would reveal where a movement is going, long in advance, about armies that are not aimed at the owner. That would be more than Détection gives for attacks aimed at them.
- The time matches the map: when the radio speaks, the movement is on the owner's land.

**Entry time.** The movement's duration is spread along its path in proportion to the step costs, the costs that make up its distance (055 §4). If `C_i` is the summed cost of the path up to cell `i` and `C_n` the total, the movement reaches cell `i` at `started_at + (arrive_at − started_at) × C_i / C_n`. The route port returns these summed costs for a path (`RoutePort.cumulativeCosts(cells)`, computed from the path finder's cost grid). The web token moves along the path by geometric length, so it can be a little ahead of or behind this time. That is acceptable for an alert.

**Scheduling** (`app/command/territory/passage.ts`):

1. When an `attack` or `spy` movement is created (`createTroopMovement`, after its finish job is scheduled, for human and system movers alike), the path is decoded and its cells (origin excluded) are matched against `territory_cell` in one query by coordinates. Cells are grouped per eligible owner. For each owner, a `territory.passage` job is scheduled at the entry time of their first crossed cell. It is a stately job with singleton key `<movement_id>:<owner_player_id>`, and its payload holds only the movement id and the owner id.
2. When territory changes (§1), the in-flight hostile movements whose remaining path meets the recomputed cells are found (attack and spy movements with `arrive_at` in the future, not horde, not concealed, path bounds intersecting the change). Jobs are scheduled for owners who have none yet, so land claimed while a movement travels is still noticed.
3. **At run time** the job reads the movement again. If it is gone (arrived, destroyed), nothing happens. Then it recomputes the crossing from the **current** territory: the owner's claimed cells on the path. If none are left, nothing happens. If the first entry is now in the future (cells changed hands), the job reschedules itself to that time. Otherwise it checks the conditions of the table again (alliance, destination, Détection) and sends the alert.
4. **Mist** (053): crossed cells inside an active mist region at run time are dropped. If none are left, no alert.

**One alert per movement per owner**: the singleton key and the « already sent » check (the movement id is stored in the report, §5) keep it to one, even when the path leaves and re-enters the territory. The alert carries the mover, the action and the entry time.

### What the owner learns

| `detection` level | Information |
| --- | --- |
| 0 | **Nothing**: no alert, no report, no event (as incoming attacks in 030). |
| ≥ 1 | The alert « Passage hostile sur votre territoire », with the **mover** (`[TAG] Joueur`, faction, link to the profile), the **action** (« Attaque » / « Espionnage »), the **entry time**, and « Voir sur la carte » (below). Higher levels add nothing. |

The alert never carries the origin, the destination, the troops (count or composition) or the crossed cells. Whatever more the owner learns comes from the map only: their territory lies inside their own vision (064: city vision 3 = city claim 3, outpost vision 2 ≥ outpost claim 1), so a passing movement is drawn there under 064's sighting rules while it stays on their land.

**« Voir sur la carte ».** `GET /world/territory/passage/:movement_id` returns the movement's **current cell** (from the summed step costs, as the entry time) when all of these hold: a passage alert for that movement was sent to the viewer, the movement is still in flight, its current cell is claimed by the viewer, and it is not inside an active mist region. Otherwise it answers `territory:passage-not-visible` (404). The web centres the map on the returned cell (with 064, the sighting token is drawn there); on `territory:passage-not-visible` the button is disabled with « Ce mouvement a quitté votre territoire ». The endpoint reveals nothing the owner's own vision does not already show.

### Grouping

Several movements of the same player crossing the same territory in a short time (a raid of five armies) give **one** report:

- When an alert is due and the owner has an **unread** `territory_passage` report about the **same mover**, created less than **15 minutes** ago (game time, `scaleGameDurationMs`), the passage is appended to that report (up to 20 passages per report) instead of creating a new one.
- The WebSocket event is still sent with `grouped: true`. The web replaces the radio message in place (same id) with the passage count.
- No other cap: one alert per movement per owner, and the movement cap (028) already bounds how many hostile movements a player can send.

## 5. Reports

### `territory_passage` (new type)

| Field | Content |
| --- | --- |
| Recipient | The territory owner. |
| Title (web) | « Passage sur votre territoire » |
| Generic columns | `origin` and `destination` both hold the **seat of the owner's settlement** that claims the entry cell: the owner's own place, so no crossed cell, origin or destination is stored. `recorded_at` = time the alert was sent. |
| Metadata (`report_territory_passage.metadata_json`) | `mover: { id, name, alliance_tag, faction_code }`, `passages: [{ movement_id, action: 'attack' \| 'spy', entry_at }]`. Nothing else. |

Web details: the mover (« [TAG] Joueur », link to the profile), then one line per passage: « 14:02 — Attaque » / « 14:20 — Espionnage », each with a « Voir sur la carte » button that is disabled once the server answers `territory:passage-not-visible` (« Ce mouvement a quitté votre territoire »).

### `rebase` gains a reason

The `rebase` report says why the troops came back: `reason` is `outpost_limit` (today's only case) or `territory_claimed`, with `claimant: { id, name, alliance_tag }` for the latter. The troops stood on the cell, so they saw who holds it. Stored in a new `report_rebase` table (`report_id`, `reason`, `claimant_player_id`). Old rebase reports without a row read as `outpost_limit`. Web copy: « Vos troupes n'ont pas pu s'établir : la case appartient désormais au territoire de [TAG] Joueur. » / « Limite d'avant-postes atteinte. ».

## 6. API, events and web

### HTTP

| Method | Path | Notes |
| --- | --- | --- |
| `GET` | `/world/territory?min_x=&max_x=&min_y=&max_y=` | **New.** Claimed cells in bounds that the viewer may see (§8), run-length encoded by row: `{ owners: [{ player_id, name, alliance_tag, faction_code, relation }], rows: [[y, x_start, x_end, owner_index]] }`. `relation` is the marker relation of 044 (`mine`, `ally`, `system`, `faction`, `enemy`). Max side 400 (`MAX_MARKER_VIEWPORT_SIDE`, like markers). Errors: `world:invalid-bounds`. |
| `GET` | `/world/cells` | Each cell gains `territory: { player_id, name, alliance_tag, relation } \| null` (null when free or not visible to the viewer). The send wizard and the cell drawer read it. |
| `POST` | `/troop/movement/estimate` | Gains `crosses_foreign_territory: boolean`: true when the path (origin excluded) has a cell of a **visible** territory (§8) of a player who is neither the sender nor a current ally. No owner is named. |
| `GET` | `/world/territory/passage/:movement_id` | **New.** `{ coordinates: { x, y } }`: the current cell of a movement the viewer received a passage alert for, while it is in flight on the viewer's territory and not misted (§4). Otherwise `territory:passage-not-visible` (404). |
| `POST` | `/troop/movement` | `territory:cell-claimed` for a `base` founding a camp on foreign land. |
| `POST` | `/city` | Settling a camp into a city: `territory:cell-claimed` (§2). |
| `GET` | `/communication/report/:id` | `territory_passage` metadata; `rebase` gains `reason` and `claimant`. |
| `GET` | `/player/:player_id/profile` | Gains `territory_cells`. |
| `POST` | `/admin/territory/rebuild` | **New**, admin gate (021): rebuilds the whole table from the settlements (§7) and answers `{ cells, players }`. Idempotent. |

API client: `client.world.territory`, `TerritoryError`, `TERRITORY_RADIUS`, the report and estimate types.

### WebSocket ([`017`](../017-realtime-websocket/spec.md))

| Event | To | Payload |
| --- | --- | --- |
| `territory:passage` | The territory owner (Détection ≥ 1) | `{ player_id, report_id, movement_id, mover: { id, name, alliance_tag }, action: 'attack' \| 'spy', entry_at, passage_count, grouped }` |
| `world:territory-updated` | Everyone (broadcast, like `world:sites-updated`) | `{ min_x, max_x, min_y, max_y }`: bounds of the recomputed cells; clients refetch the territory query when it intersects what they show. |

### Jobs ([`018`](../018-app-composition-jobs/spec.md))

| Queue | Command | When |
| --- | --- | --- |
| `territory.passage` | `sendTerritoryPassageAlert` | At a passage's entry time (§4), stately, singleton key `<movement_id>:<owner_player_id>`. |
| Boot | `ensureTerritoryBuilt` | Before the HTTP server listens: builds the table once (`data_backfill` key `territory`, §7). |

### Web

| Surface | Change |
| --- | --- |
| Map layer « Territoires » (044 / 057) | New URL token `territory`, **on by default**, toggle under « Calques ». Drawn in the scene layer under the markers (one shape, within the layer budget): a 2 px border on every cell edge between two different owners (or owner and free), in the relation colour of the markers, and a 10 % fill in the same colour. From zoom level 5 onwards, borders only. Legend entry « Territoire » per relation. Fed by `GET /world/territory` for the viewport (same fetch rhythm as markers), refetched on `world:territory-updated`. The minimap is unchanged. |
| Hover card and cell drawer | One line: « Votre territoire », « Territoire de [TAG] Joueur » (allies and others), « Territoire de Nom » for system players (no tag). No line on free cells. |
| Cell menu (`map/cell-menu.tsx`) | « Établir un avant-poste » disabled on a cell claimed by another player, reason « Territoire de [TAG] Joueur ». This reason comes before the cap and terrain reasons. |
| Send wizard (`modules/movement/send/`) | Step 2: `base` to an empty cell disabled with the same reason when `GET /world/cells` gives a foreign `territory`. Summary of `attack` / `spy`: the neutral note « Ce trajet traverse un territoire étranger » when the estimate gives `crosses_foreign_territory` (nothing otherwise). It never names the owner, and does not promise an alert (that depends on the owner's Détection). A server `territory:cell-claimed` (unseen cell) shows the translated error. |
| Radio (057) | On `territory:passage`: ALERTE « Passage hostile sur votre territoire : [TAG] Joueur — Attaque, 14:02 » with « Voir sur la carte » (calls `GET /world/territory/passage/:movement_id` and centres the map; disabled with « Ce mouvement a quitté votre territoire » once the server answers `territory:passage-not-visible`) and « Lire » → the report. Grouped passages replace it in place (id `territory-passage-<report_id>`): « … : 3 passages », « Voir sur la carte » on the latest one. |
| Reports | Details for `territory_passage` (mover, one line per passage with action, time and « Voir sur la carte »); `rebase` reason line. |
| Profile (054) | « Territoire : N cases » in the identity block. |
| Achievements (052) | `landholder` « Seigneur des terres » in the catalogue. |
| Errors | `territory:cell-claimed` and `territory:passage-not-visible` in `helpers/error-translations.ts`. |

## 7. Persistence and migration of the alpha

Migration **`000NN_territory`**, next free number at implementation time (`00040` or later: [`066`](../066-first-steps/spec.md) took `00038` and [`064`](../064-fog-and-reconnaissance/spec.md) took `00039_fog_and_reconnaissance`). It must come after 064's migration.

| Change | Detail |
| --- | --- |
| `city.claimed_since` | `timestamptz not null default now()`: existing cities get the migration time. |
| `outpost.claimed_since` | `timestamptz null`: existing permanent outposts get the migration time, temporary camps stay null (they claim nothing). |
| `territory_cell` | `cell_id uuid primary key references cell(id) on delete cascade`, `x integer not null`, `y integer not null`, `player_id uuid not null references player(id) on delete cascade`, `location_kind text not null check (location_kind in ('city', 'outpost'))`, `location_id uuid not null`, `claimed_at timestamptz not null`; unique index on (`x`, `y`), indexes on `player_id` and on (`location_kind`, `location_id`). |
| `report_territory_passage` | `report_id uuid primary key references report(id) on delete cascade`, `mover_player_id uuid null references player(id) on delete set null` (grouping key), `metadata_json jsonb not null`. |
| `report_rebase` | `report_id uuid primary key references report(id) on delete cascade`, `reason text not null`, `claimant_player_id uuid null references player(id) on delete set null`. |
| Report type | `territory_passage` (the `report.type` column has no check constraint). |
| Counter | `territory_peak` (stored counter, 052). |

Down: drop the three tables and the two columns. Run it with no passage job pending.

### Existing settlements

**Nothing is deleted and the world is not reset.** There are no disputed cells in the alpha (owner), so there is no special backfill logic:

1. The table is filled from the existing **cities and permanent outposts** with the ordinary rule of §1 (seat first, then the oldest `claimed_since`, then the tie-breaks). All of them get the migration time as `claimed_since`, so any overlap that might still exist is settled by the tie-breaks alone, deterministically. Temporary camps get no rows.
2. Migrations never import app code (054), so the migration only adds columns and tables. `ensureTerritoryBuilt` runs `rebuildTerritory` at boot, before the server accepts requests. It is a single pass over every city and permanent outpost (a few thousand at most) and takes well under a second. It is recorded in `data_backfill` so it runs once. `POST /admin/territory/rebuild` runs it again on demand.
3. Passage alerts start with movements created after the deploy. Movements already travelling are picked up by nothing: there is no backfill of passages.
4. AI players' `reserved_city_site` (058) is dropped at their next tick if it is now claimed by someone else.

## 8. Interaction with 064 « Fog and reconnaissance »

Slice 064, specified at the same time, hides settlements on cells the viewer has never seen. Territory follows the **same visibility as the settlements**:

- A claimed cell is returned by `GET /world/territory`, `GET /world/cells` (`territory`) and counted in `crosses_foreign_territory` only when the viewer may see the **settlement that claims it**, under 064's rule for settlements. Own territory is always visible, and so is allies' territory if 064 shows allies' settlements. Until 064 is implemented, every settlement is visible on the map (044), so every territory is too.
- The **building ban is enforced server-side** whatever the viewer sees. On an unseen claimed cell the menu offers « Établir un avant-poste », and the server answers `territory:cell-claimed`, whose copy does not name the owner (§2). A troop arriving there turns back with a `rebase` report that does name the claimant: the troops saw them.
- **Exploration is never blocked**: `explore`, hops, expeditions and scout watches (« En reconnaissance ») may go to, cross or stay on foreign claimed cells. Territory bans only setting up camps and founding outposts and cities by others. Camps claim nothing, so a foreign camp never turns a cell into foreign land; 064's own rule (no staying on a cell with a settlement or another player's troops) is unchanged.
- Passage alerts do not depend on the owner's map knowledge: the owner always knows their own land. The alert names the mover and the action; « Voir sur la carte » shows only the movement's current cell on the owner's own territory, which lies inside their own vision (city vision 3 = claim 3, outpost vision 2 ≥ claim 1), so it reveals nothing 064 would hide.
- Territory gives **no vision**: claiming a cell does not explore it nor reveal what stands on it. If 064 wants territory to grant sight, it will say so there.

## 9. AI and system players

- **Territory**: system players' cities and permanent outposts claim cells like anyone's (same rules, same table); their camps claim nothing.
- **Ban**: they go through the same commands (`createTroopMovement`, `citySettle`, the permanent conversion of `set-permanent.ts`), so the server enforces it. To avoid wasted moves, the AI snapshot (`app/query/player/system/ai-state.ts`) gives each known cell a new `claimed_by_other: boolean`, read from `territory_cell` for the viewport. `isOutpostCandidate` (`core/player/system/goal/outpost.ts`) and `isCitySiteCandidate` (`core/player/system/goal/city.ts`) reject such cells, and the `make_permanent` step of the goal generator (`core/player/system/goal/generator.ts`) skips a camp whose cell is claimed by another player (it stays a camp or is abandoned by the usual rules). City sites also score lower when part of their diamond is already claimed by others: score × (free or own cells of the diamond ÷ 25). A `base` that turns back with `territory_claimed` adds its cell to `failed_base_cells`, like any failed camp.
- **Alerts**: nothing is generated for system owners (§4). Their attacks and spies alert human owners with Détection ≥ 1. The planner does not read passages.
- **Spawn**: system empires (016, 025) use `selectCityFirstCell` like humans and land on free cells.

## Testing

| Area | Tests |
| --- | --- |
| Shapes | Manhattan disc of 3 = 25 cells, of 1 = 5; clipped at the world edges; terrain ignored; temporary camps produce no cell. |
| Claim rule | Seat of a city or permanent outpost always own; camps ignored (their cell can be claimed by a neighbour); earliest `claimed_since` wins; ties by distance, then kind, then id; free when uncovered; own overlaps; `rebuildTerritory` equals the result of incremental recomputes on a sequence of foundings, permanents, settles, abandons and captures. |
| Changes | Camp created, emptied, abandoned or destroyed → no change to the table; permanent conversion starts the claim with a new claim time and claims only free cells; settle claims the free diamond from its founding; permanent outpost abandoned releases to the next covering settlement; capture moves rows to the new owner with the claim time unchanged; first city. Advisory lock serializes two foundings. |
| Ban | `base` refused at creation on foreign land, allowed on own land and own settlements; allies and system players refused too; arrival on land claimed meanwhile turns the troops back with a `rebase` report (`territory_claimed`, claimant) and the cargo; `base` onto another player's camp on unclaimed land behaves as today; « Rendre permanent » and settle refused when the camp's cell is claimed by another player, allowed on free or own land; spawn skips claimed cells and prefers a free diamond; `explore`, expeditions and scout watches on foreign land not blocked; other actions not blocked. |
| Passages | Only `attack` and `spy`; owner, allies (attacks and spies), hordes and concealed attacks skipped; Détection 0 → no alert (no report, no event); Détection researched during the trip counts at run time; destination on the owner's city, outpost or troops skipped; ending inside alerts; origin cell ignored; corner graze not a crossing; one alert per movement per owner with a path that re-enters; entry time from summed step costs; job at entry time, not departure; movement gone → nothing; territory lost meanwhile → nothing; first entry moved later → rescheduled; land claimed during the trip → scheduled; mist drops cells; Ombres only from Détection 5; system owners get nothing. |
| Content | Report, event and radio carry the mover, the action and the entry time only: no origin, destination, troops, unit count or cells at any level; content identical at Détection 1 and 6. `GET /world/territory/passage/:movement_id` gives the current cell while the movement is in flight on the viewer's land and not misted, and `territory:passage-not-visible` once it has left, arrived or entered mist, or for a viewer who got no alert for it. |
| Grouping | Same mover within 15 game minutes and unread → appended (up to 20) with `grouped: true`; read report or other mover → new report. |
| HTTP | `GET /world/territory` RLE, relations, bounds errors, visibility hook; `territory` on `/world/cells`; `crosses_foreign_territory` on the estimate (visible foreign territory only, allies excluded, no owner named); passage position endpoint; profile `territory_cells`; admin rebuild behind the gate; error codes registered. |
| Migration | Up / down SQL; `claimed_since` = migration time for cities and permanent outposts, null for camps; boot build fills the table from cities and permanent outposts only; runs once. |
| AI | `claimed_by_other` in the snapshot; candidates rejected; `make_permanent` skipped on a cell claimed by another; city site score scaled; failed base remembered; reserved site dropped. |
| Objectives | `territory_peak` only rises and ignores camps; `landholder` tiers. |
| Web | Layer token and toggle; border drawing between owners (pure helper on RLE rows); hover and drawer lines; cell menu and wizard disabled reasons and precedence; wizard note « Ce trajet traverse un territoire étranger » with no owner name; radio message (mover, action, time), in-place grouping, « Voir sur la carte » centres the map and turns disabled on `territory:passage-not-visible`; report details; rebase reason; profile line; error translations. |

## Out of scope

- Territory that grows with buildings, technologies or time.
- Territory for temporary camps.
- Contesting or conquering territory cells without capturing the settlement.
- Bonuses, taxes or penalties inside a territory (production, speed, combat).
- Blocking or slowing movements through a territory, exploration and scout watches included.
- Alerts for non-hostile movements (explore, collect…), and alerts shared with allies.
- Passage alert details beyond the mover, the action and the time (origin, destination, troops, crossed cells), at any Détection level.
- Vision granted by territory (left to 064).
- Territory on the minimap.
- AI reactions to passages, and relic Détection bonuses applied to passages.
- Drawing passing movements on the map beyond what 064's sightings show (« Voir sur la carte » only centres the map on the movement's current cell).

## Updates to other specs

| Spec | Update |
| --- | --- |
| [`006`](../006-city-lifecycle-gathering/spec.md) | First-city spawn skips claimed cells and prefers a free diamond; settle refused when the camp's cell is claimed by another player (`territory:cell-claimed`); `city.claimed_since`. |
| [`010`](../010-troop-movement-combat/spec.md) | `base` refused on foreign land at creation; on arrival the troops turn back with a `rebase` report (`territory_claimed`); `crosses_foreign_territory` on the estimate; passage scheduling on `attack` / `spy` creation. |
| [`011`](../011-outposts/spec.md) | Temporary camps claim no territory; permanent outposts claim radius 1 from « Rendre permanent » (`outpost.claimed_since` set then), refused with `territory:cell-claimed` when the camp's cell is claimed by another player; abandoning a permanent outpost releases its cells; cell menu reason « Territoire de [TAG] Joueur ». |
| [`012`](../012-communication-reports/spec.md) | New report type `territory_passage` (`report_territory_passage`: mover, action, entry time); `rebase` reason (`report_rebase`). |
| [`016`](../016-system-controlled-players/spec.md) / [`058`](../058-smarter-ai-players/spec.md) | `claimed_by_other` in the AI snapshot; outpost and city-site candidates; `make_permanent` skipped on foreign land; city-site score; spawn on free cells; no alerts for system owners. |
| [`017`](../017-realtime-websocket/spec.md) | `territory:passage`, `world:territory-updated`. |
| [`018`](../018-app-composition-jobs/spec.md) | `territory.passage` queue; boot `ensureTerritoryBuilt`. |
| [`021`](../021-admin-operator-tools/spec.md) | `POST /admin/territory/rebuild`. |
| [`024`](../024-player-combat-pvp/spec.md) | Capture hands the settlement's territory to the new owner; destroyed camps change nothing (they claim nothing). |
| [`030`](../030-intelligence/spec.md) | Passage alerts need Détection ≥ 1 (nothing at 0, as incoming attacks) and carry only the mover, the action and the time at every level; never for movements aimed at the owner (no duplicate with incoming attacks, spies still unannounced). |
| [`044`](../044-world-map-revamp/spec.md) / [`057`](../057-game-shell/spec.md) | « Territoires » layer (token `territory`), hover and drawer line, `GET /world/territory`, `territory` on `/world/cells`, radio ALERTE for passages with « Voir sur la carte ». |
| [`045`](../045-movements-revamp/spec.md) | Wizard: `base` disabled on foreign land; neutral note « Ce trajet traverse un territoire étranger » in the summary of an attack or spy. |
| [`052`](../052-quests-and-achievements/spec.md) | Counter `territory_peak`; achievement `landholder`. |
| [`053`](../053-world-events/spec.md) | Hordes never alert; mist hides passages and the « Voir sur la carte » position. |
| [`054`](../054-player-profiles/spec.md) | « Territoire : N cases » on the profile. |
| [`056`](../056-guilds/spec.md) | Ombre-only spy movements alerted from Détection 5. |
| [`064`](../064-fog-and-reconnaissance/spec.md) | Territory follows settlement visibility; exploration and scout watches allowed on foreign territory (§8). |
| `CONTEXT.md` | Vocabulary above. |

## Files (expected)

| Area | Paths |
| --- | --- |
| Domain | `apps/server/src/core/territory/{constant,error,type,service}.ts` (+ `service.spec.ts`: shapes, claim rule, crossings, entry times and current cell), `apps/server/src/core/world/path/finder.ts` (summed costs of a path), `apps/server/src/core/communication/value/report-type.ts`, `apps/server/src/core/events.ts`, `apps/server/src/core/objective/{counter,constant/achievement}.ts`, `apps/server/src/core/player/system/goal/{type,outpost,city,generator}.ts` |
| Commands / queries / jobs | `apps/server/src/app/command/territory/{recompute,rebuild,passage,ensure-built}.ts`, `apps/server/src/app/query/world/{territory,territory-passage}.ts`, `apps/server/src/adapter/job-queue/territory/passage.ts`, `apps/server/src/adapter/job-queue/{job-queue,register-workers}.ts`, `apps/server/src/app/port/{job-queue,route}.ts`, `apps/server/src/index.ts` |
| Hooks in earlier slices | `apps/server/src/app/command/troop/movement/{create,rebase}.ts`, `apps/server/src/app/command/troop/movement/finish/base.ts`, `apps/server/src/app/saga/finish/base.ts`, `apps/server/src/app/command/outpost/{set-permanent,abandon}.ts`, `apps/server/src/app/command/city/settle.ts`, `apps/server/src/app/command/player/bootstrap.ts`, `apps/server/src/app/service.ts` (`selectCityFirstCell`), `apps/server/src/app/command/combat/apply-battle-outcomes.ts`, `apps/server/src/app/query/troop/movement/estimate.ts`, `apps/server/src/app/query/world/get-cells.ts`, `apps/server/src/app/query/player/system/ai-state.ts`, `apps/server/src/app/query/communication/report/get.ts`, profile query (054) |
| Port | `apps/server/src/app/port/territory.ts`, `apps/server/src/adapter/territory/{engine,neutral}.ts`, `apps/server/src/adapter/factory.ts`, `apps/server/src/test-support/vitest-setup.ts` |
| Persistence | `apps/server/src/adapter/database/migrations/000NN_territory.ts`, `apps/server/src/adapter/database/types.ts`, `apps/server/src/adapter/database/repository/{territory,report,index}.ts`, `apps/server/src/app/port/repository/{territory,generic}.ts` |
| HTTP | `apps/server/src/web/handler/world/{territory,territory-passage}.ts`, `apps/server/src/web/handler/admin/territory.ts`, `apps/server/src/web/router.ts`, `apps/server/src/web/known-error-codes.ts`, `apps/server/src/web/ws.ts`, handlers of `/world/cells`, estimate, report get and profile |
| API client | `packages/api-client/src/endpoints/world/{territory,territory-passage}.ts`, `packages/api-client/src/endpoints/{world/cells,troop/movement/estimate,communication/report/get,player/profile,admin/index}.ts`, `packages/api-client/src/{index,events}.ts` |
| Web | `apps/web/src/modules/territory/{hooks,format,ws-listener,report-details,show-on-map}.ts(x)`, `apps/web/src/modules/map/layers/territory.tsx`, `apps/web/src/modules/map/{search,toolbar,legend,hover-card,cell-menu,page,canvas}.tsx`, `apps/web/src/modules/map/drawer/cell.tsx`, `apps/web/src/modules/movement/send/{actions,recap-panel,index}.tsx`, `apps/web/src/modules/communication/report/{details,translations}.ts(x)`, profile page (054), achievement translations (052), `apps/web/src/helpers/error-translations.ts` |
| Tests | `core/territory/service.spec.ts`; `app/command/territory/lifecycle.spec.ts` on an in-memory world (claims, camps claiming nothing, ban, arrival turn-back, permanent and settle refusals, capture, abandon, spawn); `app/command/territory/passage.spec.ts` (conditions, Détection threshold, timing, rescheduling, grouping, content, position endpoint); `adapter/database/repository/territory.spec.ts` (migration SQL, RLE query); AI goal specs; web `modules/territory/*.test.ts(x)`, `map/{cell-menu,hover-card,layers}.test.tsx`, `movement/send/actions.test.ts` |
| Docs | `CONTEXT.md`, [`specs/README.md`](../README.md), sections in the specs of « Updates to other specs » |

## Assumptions (confirm on review)

1. **Manhattan** discs (25 / 5 cells), the same distance as the revealed areas of expeditions and relics. Paths are 8-neighbour, but no disc uses that distance.
2. **Claim time** decides overlaps: seat of a city or permanent outpost first, then the oldest claim; a camp made permanent claims from the moment of the change (settlements never change hands since [`070`](../070-occupation/spec.md)).
3. A `base` arriving on land claimed meanwhile **turns back** with a `rebase` report naming the claimant.
4. A camp whose cell was claimed by another player after it was set up can be neither made permanent nor settled into a city; the camp itself stays.
5. Alerts fire **when the movement enters** the territory.
6. Same-faction non-allies alert like anyone else.
7. Movements **aimed at the owner** never raise a passage alert (030 covers attacks; spies stay unannounced).
8. Grouping per mover within **15 game minutes**, up to 20 passages per report; no other rate limit.
9. Hordes and concealed attacks never alert; Ombre-only spies only from Détection 5; mist hides passages.
10. « Territoires » layer **on by default**; territory shown on the profile; achievement `landholder` 50 / 150 / 300.

## Implementation notes

### What was built

- **Domain** (`core/territory/`): radii, grouping window (15 game minutes, 20 passages) and Détection threshold in `constant.ts`; `TerritoryError` (`territory:cell-claimed`, `territory:passage-not-visible`); `TerritoryService` (Manhattan shapes clipped at the world edges, `claimantOf` with the seat → oldest claim → distance → city before outpost → smallest id rule, `claimsOf` for one settlement, `rebuild` for the whole world, `firstCrossings` of a path with corner grazes ignored, `timeAt` / `indexAt` from the summed step costs of `core/world/path/finder.ts`). New report type `territory_passage`, events `territory:passage` and `world:territory-updated`, counter `territory_peak`, public achievement `landholder` (50 / 150 / 300).
- **Port and adapters**: `app/port/territory.ts` (`TerritoryPort`: `claimsAt`, `claimsInBounds`, `assertMaySettle`, `onSettlementChanged`, `onCaptured`, `onHostileMovementCreated`), `adapter/territory/engine.ts` (the game) and `adapter/territory/neutral.ts` (specs that do not test territory: nothing claimed, nothing banned). Repository `adapter/database/repository/territory.ts` (advisory lock, claimants with their seat, RLE reads, `replaceCells`, `replaceAll`, `reassignLocation`, counts, passage and rebase report rows).
- **Commands**: `app/command/territory/recompute.ts` (recompute the cells of a changed disc under the lock, raise `territory_peak`, reschedule passages over the changed cells, emit `world:territory-updated` after commit), `rebuild.ts`, `ensure-built.ts` (boot, `data_backfill` key `territory`), `passage.ts` (schedule at the entry time, reschedule, send the alert, group). Hooks in `troop/movement/create.ts` (ban for `base` to an empty cell, passage scheduling for `attack` / `spy`), `saga/finish/base.ts` + `troop/movement/rebase.ts` (arrival on claimed land turns back with `territory_claimed`), `outpost/set-permanent.ts`, `outpost/abandon.ts`, `city/settle.ts`, `player/bootstrap.ts` + `app/service.ts` (spawn prefers a free diamond), `combat/apply-battle-outcomes.ts` (capture keeps the claim time).
- **Jobs**: queue `territory.passage` (`adapter/job-queue/territory/passage.ts`), one job per movement and owner at the entry time.
- **Queries and HTTP**: `GET /world/territory` (RLE rows plus owners with their relation, filtered by 064's settlement visibility), `GET /world/territory/passage/:movement_id`, `territory` on `/world/cells`, `crosses_foreign_territory` on the estimate, `territory_cells` on the profile, `territory_passage` and the rebase reason on report get, `POST /admin/territory/rebuild` behind the admin gate. `territory:passage` goes only to the owner, `world:territory-updated` to everyone.
- **AI**: `claimed_by_other` in the snapshot, outpost and city-site candidates rejected, `make_permanent` skipped, city-site score × free-or-own share of the diamond, reserved site dropped once claimed, failed base remembered.
- **Web**: `modules/territory/` (`format`, `borders`, `hooks`, `ws-listener`, `report-details`, `show-on-map`), the « Territoires » layer (`map/layers/territory.tsx`: one shape in the scene layer, 10 % fill below zoom 5, 2 px borders inside each owner's cells), toolbar toggle and URL token `territory`, legend section, hover card and drawer line, cell menu and send wizard reasons, the wizard note, the ALERTE radio message with « Lire » and « Voir sur la carte », the report details, the rebase reason line, the profile line, the achievement copy and the error translations.

### Migration `00041_territory`

Numbered `00041`, not `00040`: the captured-city roster fix took `00040_captured_city_rosters` before this slice landed (the spec asked for the next free number). Self-contained (no app import), in the migrator's transaction. Up adds `city.claimed_since` (`not null default now()`), `outpost.claimed_since` (set to the migration time for permanent outposts, null for camps), creates `territory_cell`, `report_territory_passage` and `report_rebase` with their indexes, then **fills `territory_cell`** from every city and permanent outpost with a frozen copy of the §1 rule, in batches of 1 000. Nothing is deleted. Down deletes the `territory_passage` reports, the `territory_peak` counters, the `landholder` achievements and the `data_backfill` row `territory`, then drops the three tables and the two columns.

Tested on a copy of the local database (`createdb -T eoneom`), first migrated to `00040_captured_city_rosters`, with 4 002 synthetic outposts added to the copy (3 219 permanent, 783 camps, one permanent outpost two cells from a city, one camp next to it): up 0.52 s (15 519 cells for 3 cities and 3 219 permanent outposts, camps without cells, the outpost keeping the cells nearer to it), down 0.08 s (every other table's row count and the city and outpost rows identical), up again 0.51 s with the same rows. On that copy the boot `ensureTerritoryBuilt` then rebuilt the same 15 519 rows with the app's rule (0.46 s), raised `territory_peak` for the human player only, and was a no-op on a second boot.

### Deviations

- **The migration fills the table itself** (the owner's implementation request), instead of leaving it to the boot step (§7.2). `ensureTerritoryBuilt` is kept: it rebuilds the same rows once at boot (`data_backfill` key `territory`) and raises the players' `territory_peak`, which the migration does not touch.
- **Down removes more than the schema**: passage reports, `territory_peak` counters, `landholder` achievements and the `data_backfill` row go too, so code before 065 never meets them and a later up rebuilds cleanly.
- Every existing claim gets the same migration time, so overlaps in the alpha are settled by distance, then kind, then id (as §7 says).
- A `base` turned back with `territory_claimed` goes to the nearest own city with its cargo, like the outpost cap; only `territory_claimed` writes a `report_rebase` row, an `outpost_limit` rebase reads as before (old reports without a row read as the outpost limit).
- `territory:cell-claimed` answers HTTP 400 and `territory:passage-not-visible` HTTP 404 (error middleware), instead of the usual 200 + `nok`.
- Mist (053) hides other players' territory on misted cells, as it hides their settlements; own territory always shows.
- A cell claimed by a settlement the viewer knows only from a 064 sighting shows the owner of that sighting.
- `territory` is also returned on Inconnu cells of `/world/cells` when the claiming settlement is visible.
- The AI city-site score divides by 25 even for diamonds clipped by the world edge, so edge sites score a little lower.
- **Web reads**: the map's hover card, drawer and cell menu read the owner from the `/world/territory` query that draws the layer (the same 50 %-padded bounds as the markers); the send wizard reads `territory` from `/world/cells`. The territory query is fetched even while the layer is off, since the cell menu needs it.
- An explicit `layers=` URL without the `territory` token turns the layer off, like every other token; the default (no `layers=`) has it on.
- Grouped passages read « Passage hostile sur votre territoire : [TAG] Joueur — N passages » on the radio (one message per report, replaced in place).
- The radio gained a generic second action (`extra` on a message, disabled with a reason through `disableRadioExtra`) for « Voir sur la carte ».
- No dedicated snapshot spec for `ai-state.ts`: `claimed_by_other` is covered through the goal specs (`outpost`, `decisions`, `generator`).

## Halte, redirection et interception (slice 068)

Entry times and the current cell use `MovementTimeline`; passages are scheduled again on a redirected path; posts of any stance may stand on foreign territory (not on settlements); a redirected `base` checks the ban. New alert kind, the **stationing alert**: a foreign post appearing on the owner's land, or land newly claimed under it, gives a `territory_post` report, a `territory:post` event and a radio ALERTE with « Voir sur la carte », whatever the owner's Détection, allies and system owners excluded, grouped per post owner like passages. See [`068`](../068-halt-and-interception/spec.md).

## Occupation, milice et révolte (slice 070)

Territory never changes hands; « a capture keeps it » is removed. See [`070`](../070-occupation/spec.md).

## Nuages mobiles (slice 071)

Mist checks for passages and « Voir sur la carte » use the cloud's position at the instant of the check. See [`071`](../071-drifting-weather/spec.md).

## Trouées (slice 076)

A mist's effects on territory are lifted inside its open Trouées (through `isMisted`). See [`076`](../076-favourable-weather-and-seeding/spec.md).
