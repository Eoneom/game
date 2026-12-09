# Slice 010 — Troop movement and combat outcomes

**Status**: As implemented on `main` (brownfield). PvP evidence updated after slice [`024`](../024-player-combat-pvp/spec.md) (O005).

**Index**: Troop movement & combat (peaceful)

## Summary

Players create **movements** between map coordinates with an action (`MovementAction`: `explore`, `base`, `transport`, `attack`, `spy` — slice [`030`](../030-intelligence/spec.md), `reinforce` — slice [`033`](../033-alliances/spec.md), `exchange` — slice [`035`](../035-faction-exchange/spec.md), created by the system only). Troops are deducted from origin cell stacks; a pg-boss job finishes at arrival and runs a **saga** (`sagaFinishOneMovement`) that dispatches to explore/base/transport/attack finish handlers. Peaceful outcomes include exploration updates, temporary/permanent outposts, city settle side effects, resource transport, and **communication reports** ([`012`](../012-communication-reports/spec.md)); `rebase` exists as a report type only, not as a `MovementAction`.

**`attack`** ([`024`](../024-player-combat-pvp/spec.md)) requires a `combat_strategy`, at least one `combat`-role troop, no `scout`-role troop, and an enemy-faction target. On arrival `sagaFinishAttack` opens a **battle** (attacker strategy from the movement; defender strategy from the target garrison's `default_combat_strategy`, `balanced` when unset — see [`009`](../009-troops-stationary/spec.md#garrison-defense-strategy-024)). Up to five rounds run through `combat.round.advance`; outcomes (occupation, loot, temporary-outpost destruction, retreat) are applied and two battle reports are written.

**Movement duration**: `TroopService.getMovementDuration` uses the **slowest** unit in the movement. Since slice [`027`](../027-military-economy-technologies/spec.md), a `combat`-role unit's speed is multiplied by `1 + 0.04 × tactical_propulsion` (owner's level); carriers, civilians and scouts are unchanged, so a mixed movement keeps the slower speed. The level is read when the movement is created (`createTroopMovement`, `POST /troop/movement/estimate`, return trips via `createReturnBaseTrip`); research finished later does not change a movement under way. Battle retreats are instantaneous placement on the origin cell ([`024`](../024-player-combat-pvp/spec.md)), so no duration applies. Since slice [`039`](../039-confederation-identity/spec.md), a movement with **no** `combat`-role unit gets the owner's faction logistics speed multiplier (Confederation × 1.05) on its slowest speed: explore, transport, base, spy, exchange convoys (and their redirected legs) and return trips. It is snapshotted at creation like Propulsion; since Propulsion only boosts `combat`-role units, the two never apply to the same movement.

**Depends on**: troops ([`009`](../009-troops-stationary/spec.md)), world ([`005`](../005-world-grid-visibility/spec.md)), outposts ([`011`](../011-outposts/spec.md)), cities ([`006`](../006-city-lifecycle-gathering/spec.md)).

## HTTP

| Method | Path | Auth | Handler |
| --- | --- | --- | --- |
| `GET` | `/troop/movement` | yes | `troopListMovementHandler` |
| `POST` | `/troop/movement` | yes | `troopCreateMovementHandler` |
| `GET` | `/troop/movement/capacity` | yes | `troopMovementCapacityHandler` → `{ used, limit }` (slice [`028`](../028-command-center-shelter/spec.md)) |
| `GET` | `/troop/movement/incoming` | yes | `troopListIncomingMovementHandler` → incoming attacks filtered by the live `detection` level (slice [`030`](../030-intelligence/spec.md)) |
| `GET` | `/troop/movement/:movement_id` | yes | `troopGetMovementHandler` |
| `POST` | `/troop/movement/estimate` | yes | `troopEstimateMovementHandler` |

**Movement visibility**: a movement is listed while its `troop.movement.finish` job is pending. An arrived **attack** keeps its movement row until the battle ends; `GET /troop/movement` and `GET /troop/movement/:movement_id` both return it while the battle is `in_progress`, with `battle_id` set and `arrive_at` = battle start (the list hid it before [`045`](../045-movements-revamp/spec.md)); otherwise `battle_id` is `null`. After the battle finishes the movement is deleted (`troop:movement:not-found`).

**Movements page fields** ([`045`](../045-movements-revamp/spec.md)): `movement.is_return` (migration `00022_movement_return`, default `false`) is set by `createReturnBaseTrip`, the automatic reinforcement return and the owner recall; `kind` on `GET /troop/movement` and `GET /troop/movement/:movement_id` is `convoy` when `exchange_trade_id` is set, else `return` when `is_return`, else `outgoing`. List entries also carry `battle_id` and `troops` (one `troop.listByMovementIds` read); the detail carries `combat_strategy`. `POST /troop/movement` answers `{ movement_id, deleted_outpost_id? }`; `POST /troop/movement/estimate` adds `modifiers: { propulsion_level, non_combat_speed_multiplier, carrier_capacity_multiplier }` (`duration` stays in seconds).

| `TroopError` (movement-related) | Meaning |
| --- | --- |
| `troop:movement:not-owner` | Movement owned by another player |
| `troop:movement:not-found` | Unknown or already finished movement |
| `troop:movement:action-not-implemented` | Unsupported action in saga |
| `troop:movement:transport-capacity-exceeded` | Transport payload too large |
| `troop:movement:transport-resources-required` | Transport without resources |
| `troop:movement:transport-resources-not-allowed` | Resources on non-transport action |
| `troop:movement:limit-reached` | Player already owns `movement_limit` movements (slice [`028`](../028-command-center-shelter/spec.md)) |
| `troop:movement:foreign-origin` | From another player's city, only a `base` recall to one of the player's own cities or outposts is allowed (slice [`033`](../033-alliances/spec.md)) |

**Departure time** ([`044`](../044-world-map-revamp/spec.md)): `movement.started_at` (`timestamptz`, default `now()`, migration `00023_movement_started_at`) is written from the `start_at` given to `TroopService.createMovement` (player orders, rebase and return trips, reinforcement returns, exchange convoys and their carriers' trips home); rows in flight at migration time got `now()`. `GET /troop/movement` and `GET /troop/movement/:movement_id` entries carry `departure_at` (ms), which the map uses to place each movement's progress dot.

**Transport cargo**: movement resources are plastic, mushroom, plasma and water (slice [`035`](../035-faction-exchange/spec.md), `movement.water`). Load = Σ amount × `resource_transport_weight` (plastic 1, mushroom 1, plasma 100, water 2) against the carriers' `transport_capacity` (`carrier`-role units of a Confederation player carry × 1.10, rounded per unit, slice [`039`](../039-confederation-identity/spec.md); the movement estimate shows the boosted capacity and speed). Request bodies that omit `water` count it as 0 (`getResourcesFromBody`). On arrival, cities take every unit of plasma and water (no cap); outposts store no water, so it stays in the cargo and returns with the carriers (the estimate flags `destination_capacity_exceeded`).

**Faction exchange** ([`035`](../035-faction-exchange/spec.md)): each fill creates two `exchange` convoys (goods seller → buyer, water buyer → seller) with `movement.exchange_trade_id` set; `POST /troop/movement` refuses that action (`troop:movement:action-not-implemented`). Arrival (`sagaFinishExchange`) adds the cargo to the recipient's stock ignoring warehouse capacity, goes on to the recipient's closest city when the destination changed hands, or turns back with the cargo when the recipient has no city; the carriers return with an automatic `base` movement that keeps the trade link. **Reserved carriers**: carriers held by open exchange orders stay on the city cell but cannot move: `createTroopMovement` checks `available = stack count − reserved` (`ExchangeService.availableTroops`, `exchange.listReservedInCell`).

**Movement cap** ([`028`](../028-command-center-shelter/spec.md)): `movement_limit = 5 + Σ command_center level` over the player's cities; every `movement` row of the player counts (`movement.countByPlayer`), except exchange convoys and their carriers' return trips (`exchange_trade_id` set, slice [`035`](../035-faction-exchange/spec.md)). `createTroopMovement` (every action) rejects at the cap; a rebase (`rebaseTroopMovement`) runs the same check but excludes the inbound movement it replaces, so it is only blocked when the player is over the cap (after losing a city). Automatic return trips (`createReturnBaseTrip` from explore / transport) and battle retreats are never checked. Losing a city lowers the limit without cancelling movements under way.

| `CombatError` (attack movements) | Meaning |
| --- | --- |
| `combat:same-faction-attack` | Target belongs to the attacker's faction |
| `combat:no-valid-target` | No enemy stack or settlement at the destination |
| `combat:combat-troop-required` | Army has no `combat`-role troop |
| `combat:scout-not-allowed-on-attack` | Army includes a `scout`-role troop |
| `combat:strategy-required` | `attack` without `combat_strategy` |
| `combat:battle-not-found` | Unknown battle id (round job / outcomes) |

**`spy`** (slice [`030`](../030-intelligence/spec.md)): `espionage` ≥ 1, `scout`-role troops only, and an enemy-faction target resolved like an attack (`resolveSpyTarget` wraps `resolveAttackTarget`); same-faction targets keep `combat:same-faction-attack`, the movement cap applies, no `combat_strategy`. On arrival `sagaFinishSpy` rolls `p_success = clamp(0.50 + 0.15 × gap + 0.02 × (scouts − 1), 0.05, 0.95)` (`gap = espionage − target detection`, read at arrival): success writes a `spy` report, marks the cell explored and sends the scouts home with an automatic `base` movement (like `explore`); failure deletes the scouts and the movement and also writes a `spy_detected` report for the target; a vanished or same-faction target ends the mission without a roll and the scouts return. Spy movements are never announced to the target.

| `IntelError` (spy movements) | Meaning |
| --- | --- |
| `intel:espionage-required` | Player has no `espionage` level |
| `intel:scout-only` | Selection is empty or includes a non-`scout` troop |
| `intel:no-valid-target` | No enemy stack or settlement at the destination |

**`reinforce`** (slice [`033`](../033-alliances/spec.md)): the destination must be a city owned by another member of the player's alliance (`alliance:invalid-reinforce-target`; outposts, own cities and non-members are rejected), with `combat`-role troops only, at least one (`alliance:combat-troops-only`); the movement cap applies. On arrival `sagaFinishReinforce` re-checks the target: the troops are merged into the owner's own stacks on the host cell (rows keep the owner's `player_id`) and the host gets a `reinforcement` report and `reinforcement:arrived`; otherwise they come home with an automatic `base` movement (no cap check). **Recall**: stationed troops leave only through their owner's `base` movement from the host cell to one of the owner's cities or outposts (counts toward the cap, emits `reinforcement:recalled` to the host); every other action from another player's city is `troop:movement:foreign-origin`. Leaving, being kicked from or dissolving the alliance sends the troops between the former allies home automatically (closest city, no cap check). `GET /troop/reinforcement?city_id=` lists the allied troops stationed in one of the caller's cities; `GET /troop/reinforcement/abroad` lists the caller's troops stationed in allied cities.

**Incoming attacks** ([`030`](../030-intelligence/spec.md)): `GET /troop/movement/incoming` lists other players' `attack` movements whose destination cell holds one of the player's cities, outposts or stationary troops (`movement.listIncomingAttacks`), while their finish job is pending. Fields follow the player's `detection` level read on each call: none at 0 (`[]`), target and `arrive_at` at 1, `attacker` at 2, `unit_count` (nearest 10) at 3, `troops` from 4; the strategy is never sent. Creating an attack emits `movement:incoming` to the defender when their `detection` ≥ 1.

Tests: `apps/server/src/web/handler/troop/movement/*.spec.ts`, `apps/server/src/app/command/troop/movement/*.spec.ts`, `apps/server/src/app/query/troop/movement/*.spec.ts`, `apps/server/src/app/saga/finish/*.spec.ts`, `apps/server/src/app/command/combat/*.spec.ts`.

## Background jobs

| Queue | Command |
| --- | --- |
| `troop.movement.finish` | `sagaFinishOneMovement` |
| `combat.round.advance` | `advanceCombatRound` (`{ battle_id, round }`; next round scheduled at `COMBAT_ROUND_INTERVAL_MS` = 0, i.e. rounds chain immediately) |

On success: `AppEvent.TroopMovementFinished`; if base saga created an outpost, also `AppEvent.OutpostCreated`. Missing movement at finish is logged and swallowed (`troop:movement:not-found`). When a battle ends, after the outcome transaction commits, `AppEvent.BattleFinished` is emitted once per participant with `{ player_id, report_id, perspective, winner }` ([`017`](../017-realtime-websocket/spec.md)).

## Saga routing

`MovementAction.EXPLORE` → `sagaFinishExplore`; `BASE` → `sagaFinishBase`; `TRANSPORT` → `sagaFinishTransport`; `ATTACK` → `sagaFinishAttack`; `SPY` → `sagaFinishSpy` (slice [`030`](../030-intelligence/spec.md)); `REINFORCE` → `sagaFinishReinforce` (slice [`033`](../033-alliances/spec.md)); `EXCHANGE` → `sagaFinishExchange` (slice [`035`](../035-faction-exchange/spec.md)); default → `MOVEMENT_ACTION_NOT_IMPLEMENTED`.

`TroopMovementGetActionQuery` resolves action for a movement id.

## Battle persistence

| Table | Content |
| --- | --- |
| `battle` | One row per attack movement (`movement_id` unique): participants, cell, target kind/id, strategies, `current_round`, `status`, `winner`, `state_json` (current stacks per side, attacker origin, cumulative losses) |
| `battle_round` | One row per resolved round (PK `battle_id, round`): attack/life pools per side and per-side losses (migration `00009`; rounds were previously in `state_json.round_summaries`) |

`BattleEntity.round_summaries` is loaded from `battle_round`; the repository inserts new rounds idempotently.

## Battle wreckage ([`048`](../048-battle-wreckage/spec.md))

- **`collect`** (« Récupérer »): carriers and salvagers only, on any explored cell (`wreckage:cell-not-explored`, `wreckage:collector-only`), no cargo, checked against the movement cap. A pickup on the origin's own cell takes 300 s and has no return trip; otherwise the arrival (`sagaFinishCollect` → `finishTroopCollectMovement`) takes what fits, writes a `collect` report and sends the collectors home with the pickup. `POST /troop/movement/estimate` accepts an optional `action` for the local duration.
- **Carriers' return trip after a field win**: after an attacker win against a field stack or a temporary outpost, every surviving carrier leaves in an automatic `base` return trip (`is_return`) to the attack's origin with loot + hauled wreckage; combat troops stay. It counts toward the cap without being checked.
- **`explore`** arrivals reveal the destination's wreckage to the explorer (`revealWreckage`), and the exploration report's `resources` hold the wreckage seen.

## Web UI

`apps/web/src/modules/movement/` — since [`045`](../045-movements-revamp/spec.md): tabbed list « Sortants / Entrants / Retours / Convois » (compact tables, shared 1 s ticker, sort in the URL), details at `…/world/movement/$movementId` (« En bataille depuis HH:mm » when `battle_id` is set, strategy, troops, cargo), and the 3-step send wizard `MovementSendWizard` at `…/world/movement/send` (destination → action and troops → summary) whose state lives in the URL; attack strategy picker in `send/strategy`. Slice [`030`](../030-intelligence/spec.md): « Espionner » (scouts only, Espionnage ≥ 1) with an odds preview in the summary, and incoming attacks in the « Entrants » tab fed by `GET /troop/movement/incoming`. Troop module `ws-listener` listens for `troop:movement-finished` and `battle:finished` (refreshes movement list and detail). Since [`044`](../044-world-map-revamp/spec.md) the world map draws own movements as arrows (`modules/map/layers/movements.tsx`) and the details panel shows « Départ : HH:mm ».

## API client

`packages/api-client/src/endpoints/troop/movement/` (`TroopGetMovementDataResponse.battle_id`; `kind`, `battle_id`, `troops`, `combat_strategy`, `movement_id`, estimate `modifiers` and the `MovementKind` export since [`045`](../045-movements-revamp/spec.md); `departure_at` on list and detail since [`044`](../044-world-map-revamp/spec.md)).

## Objective counters ([`052`](../052-quests-and-achievements/spec.md))

Outbound arrivals count in their transaction: `explore` → `explorations_finished`; `base` only when it creates an outpost → `outposts_founded`; `transport` → `transports_delivered` and `resources_transported` (what reached the stock, not the overflow riding home); a successful `spy` mission (intel report) → `spy_missions`; a stationed `reinforce` → `reinforcements_arrived` for the troops' owner. Return trips count nothing. Battle counts are slice 054's battle record (`ObjectiveRecorder.notify` after `recordBattleStats`).

## Expeditions ([`049`](../049-exploration-sites-events/spec.md))

`explore` is redefined: `createTroopMovement` stores `movement.site_id` (the site visible to a human sender on the destination; `site:already-visited` once their visit is used) and `site_stance` (default `careful`); `base` to a public site cell is refused (`site:cell-has-site`). On arrival `finishTroopExploreMovement` explores the cell as before, then a human owner's expedition draws a site event and **waits** (`movement.site_event_id`, no return trip, the row keeps counting toward the cap); a plain explore rolls a 12 % trouvaille (`expedition` report instead of `exploration`). The resolution (`app/command/expedition/{resolve,finish}.ts`) creates the return trip with the surviving troops, recruits and the carried loot (`schedule: 'always'`), or deletes the movement when every unit died. System players never trigger site events. Movement list / get answer waiting expeditions (arrival time = the site event's creation) with `site` and `site_event`.

## Relics ([`050`](../050-relics/spec.md))

At creation (`createTroopMovement`, `POST /troop/movement/estimate`, `createReturnBaseTrip`), `AppService.getRelicSpeedMultiplier` folds the owner's relic `movement_speed_multiplier` effects (`player` scope, or `city` scope when the movement leaves the holding city; `combat` / `non_combat` from the composition) and `TroopService.createMovement` / `getMovementDuration` / `getSlowestSpeed` take it as `relic_speed_multiplier`, snapshotted like Propulsion. An attack leaving a city under « Nuit sans étoiles » gets `movement.concealed = true` (migration `00028_relics`): it is never notified (`movement:incoming`) nor listed in the target's incoming attacks. The estimate's `modifiers.relic_speed_multiplier` is sent when it is not 1.

## World events ([`053`](../053-world-events/spec.md))

`MovementAction.CARAVAN` (« Vendre à la caravane »): carriers only, whole lots of the caravan's resource, to the cell of an active « Caravane marchande » (`world-event:caravan-not-here`, `world-event:caravan-wrong-resource`, `world-event:caravan-carriers-only`); it counts toward the movement cap and is checked; the sale happens on arrival (`app/command/troop/movement/finish/caravan.ts`) and the return trip brings the water and the unsold lots home (counted, never checked). Storm and mist regions multiply movement durations (× 1.25, × 1.1) when the origin or the destination is inside: `TroopService.getMovementDuration` / `createMovement` take a `duration_multiplier`, fixed at creation (sends, return trips, the carriers' battle return, the estimate). `createMovement({ arrive_at })` gives horde movements a fixed arrival; `movement.world_event_id` marks them.

## World generation ([`055`](../055-world-generation/spec.md))

Every movement follows the fastest A* path over the terrain (`RoutePort`, `app/command/troop/movement/route.ts`): its cost is the distance (2 500 per orthogonal step on plain, × 1.414 diagonal, terrain and river costs, roads 0.5), the compressed cells are stored in `movement.path` and returned as turn points by `GET /troop/movement`, `GET /troop/movement/:id` and the estimate (with `route: { steps, road_steps }`). No path → `movement:unreachable`. Return trips, reinforcement returns, wreckage hauls, exchange convoys and horde waves use paths too. The defender of a battle gets the terrain multiplier of the battle cell on its troops (055 §7).

## Guilds ([`056`](../056-guilds/spec.md))

`MovementAction.SUPPORT` (« Soutenir »): non-combat troops stationed in an own or same-faction human city until recalled (`finish/support.ts`). Guild speed (Convoyeurs boost without combat units, returning carriers, Relais routier) is folded into the relic speed multiplier at creation. Transport arrivals, collects, battles, spy reports, explores and expeditions are the completion triggers of the guild board; a guild pickup sends empty carriers and continues as a new transport. The « Caravane blindée » only transports and moves home.

## Resource routes ([`061`](../061-resource-routes/spec.md))

A route trip is a normal `transport` created by the `route.check` job through `createTroopMovement` with `route_id` (`movement.route_id`, migration `00033_resource_routes`, also set on the carriers' return trip by `createReturnBaseTrip`); `GET /troop/movement` (list and get) carries `route_id`. `createTroopMovement` subtracts the carriers assigned to the player's routes leaving the origin cell (`ResourceRoutePort.reservedCarriers`, except the route sending the trip) on top of the exchange reservations. The transport finish of a route trip skips the guild board, may unload in the city of a current ally who does not refuse the sender (`resolveRouteDepositTarget`, up to its warehouses), writes no `transport` report and no return report for the owner (the route history replaces them) and hands the outcome to the route (`onTripArrived`); an ally who receives cargo gets a `delivery` report. After each battle, `applyBattleOutcomes` calls `onSettlementBattle` (carriers lost at a route origin leave their routes; a captured city or permanent outpost deletes the routes leaving it and pauses those toward it).

## Evidence index

| Area | Paths |
| --- | --- |
| Commands | `apps/server/src/app/command/troop/movement/`, `apps/server/src/app/command/combat/{advance-round,apply-battle-outcomes}.ts` |
| Sagas | `apps/server/src/app/saga/finish/` (incl. `attack.ts`) |
| Queries | `apps/server/src/app/query/troop/movement/` |
| Combat core | `apps/server/src/core/combat/` (`combat-service.ts`, `entity/battle.ts`, `type/battle-stack.ts`) |
| Persistence | `apps/server/src/adapter/database/repository/battle.ts`, migrations `00006_player_combat_pvp.ts`, `00009_battle_round.ts`, `00023_movement_started_at.ts` (044, `repository/movement.ts` + `movement.spec.ts`) |
| Jobs | `apps/server/src/adapter/job-queue/troop/movement-finish.ts`, `apps/server/src/adapter/job-queue/combat/advance-round.ts` |
| HTTP | `apps/server/src/web/handler/troop/movement/` |
| Web | `apps/web/src/modules/movement/` |

## Fog and reconnaissance (slice 064)

An explore maps every crossed cell and a disc around its destination (radius 0 without a scout). A scout-only party with no cargo stays « En reconnaissance » on a field cell (a `field_post`), and goes on with « Avancer vers… » or « Rentrer »; a hop's return trip goes to the nearest own place. Every action but `explore` and the caravan is refused on a cell the sender does not know (`world:cell-unknown`, human players only). See [`064`](../064-fog-and-reconnaissance/spec.md).

## Territory (slice 065)

A `base` to an empty cell is refused at creation on another player's territory (`territory:cell-claimed`, allies and system players included); on arrival on land claimed in the meantime the troops turn back to their nearest own city with their cargo and a `rebase` report naming the claimant (`report_rebase`, reason `territory_claimed`). Every other action, `explore` included, goes anywhere. The estimate returns `crosses_foreign_territory` (visible foreign land on the path, no owner named), and creating an `attack` or `spy` schedules its passage alerts. See [`065`](../065-territory/spec.md).

## Halte, redirection et interception (slice 068)

`POST /troop/movement/:movement_id/halt` and `POST /troop/movement/:movement_id/redirect`; actions `intercept` (with `target_movement_id`, no destination) and `ambush`; leg anchor columns `leg_started_at` / `leg_start_cost` read through `MovementTimeline`; the finish job is rescheduled on a redirection or a battle delay; the origin may be an own field post's cell (troops and cargo from the post); reads carry `controls`, `current`, `paused_until`, `leg_departure_at`, `leg_start_index` and `target_movement_id`, and `path` starts at the leg anchor. The estimate previews a redirection (`movement_id`, `regroup`) or an interception (`target_movement_id`, `interception`, `intercept_error`). See [`068`](../068-halt-and-interception/spec.md).
