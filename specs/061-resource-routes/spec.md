# Slice 061 — Resource routes: recurring transports

**Status**: Implemented. See [Implementation notes](#implementation-notes).

**Index**: Resource routes: recurring transports

## Summary

Moving resources is manual today: every transport from an outpost to a city, or between cities, is a send-wizard round ([`045`](../045-movements-revamp/spec.md)). This slice adds **resource routes**: the player sets up a route once (origin, destination, carriers, what to carry) and it **leaves on its own**, every X hours or when a condition holds, until paused or deleted.

- **Endpoints**: outpost → own city, city → own city, city → own outpost, and city → an **ally's city** ([`033`](../033-alliances/spec.md)).
- **Cargo**: a **fixed amount** per resource each trip, never taking the origin below a **reserve**.
- **Departure**: on an **interval** or when a **threshold** holds (origin fill, destination stock).
- **Troops**: carriers **assigned to the route**, reserved for it.
- **Limits**: only the movement cap ([`028`](../028-command-center-shelter/spec.md)); each trip is a normal transport while it travels.
- **Failures**: a convoy lost in battle **pauses the route** with a radio alert; a departure with nothing to carry or no free carriers is skipped.
- Carriers **return empty**.

Other recurring movements (raids, spying, patrols, reinforcements, expeditions, wreckage sweeps) are kept as follow-ups ([Out of scope](#out-of-scope)).

**Depends on**: [`010`](../010-troop-movement-combat/spec.md) (transport, return trips), [`011`](../011-outposts/spec.md) (outpost stock), [`028`](../028-command-center-shelter/spec.md) (movement cap), [`033`](../033-alliances/spec.md) (allies), [`035`](../035-faction-exchange/spec.md) (water, troop reservations), [`045`](../045-movements-revamp/spec.md) (movements panel), [`055`](../055-world-generation/spec.md) (paths), [`057`](../057-game-shell/spec.md) (panels, radio).

## Decisions (locked)

Outcome of an interview with the player (2026-11-29).

| Topic | Decision |
| --- | --- |
| Scope | **Resource routes only** for now; the other recurring movements are listed for later. |
| Trigger | **Interval or threshold**, chosen per route. |
| Troops | **Assigned to the route** and reserved. |
| Limits | **Only the movement cap**: no separate route limit; each trip takes a movement slot while travelling. |
| Cargo | **Fixed amounts** per resource, with a **reserve kept at the origin**. |
| Endpoints | **Outpost → own city**, **city → own city**, **to an ally's city**, **city → own outpost**. |
| Failures | **Pause and warn** on a convoy lost in battle; skip a departure when nothing can go. |
| Return | **Empty**: one-way routes. |

## Vocabulary (in `CONTEXT.md`)

| Term | Meaning |
| --- | --- |
| **Route** (*route*) | A recurring transport set up once: origin, destination, assigned carriers, cargo rules and a departure rule. |
| **Trip** (*convoi de route*) | One transport movement sent by a route. |
| **Reserve** | The minimum stock of a resource a route never takes from its origin. |
| **Assigned carriers** | Carriers reserved for a route; other movements cannot use them. |

## 1. Route definition

| Field | Rule |
| --- | --- |
| Name | Optional, up to 40 characters (default « Origine → Destination »). |
| Origin | An own city or own permanent outpost. |
| Destination | An own city; an own permanent outpost (only from a city); or a city of a member of the player's alliance (from an own city or outpost). Not the origin itself. |
| Assigned carriers | Carrier-role troops (010) stationed at the origin, including guild carriers of [`056`](../056-guilds/spec.md) (Caravane blindée, Mégaporteur). At least one unit. |
| Cargo | Per resource (plastic, mushroom, plasma, water): an **amount per trip** (0 = not carried) and an origin **reserve** (default 0). |
| Departure rule | One of: **every X** (from 15 min to 7 days, scaled by `GAME_TIME_SCALE`); **when the origin is ≥ N % full** (N 10–100, outposts and cities: the fullest of plastic and mushroom warehouses); **when the destination's stock of a resource is below N**. |
| State | `active`, `paused` (by the player or after a loss), with the reason. |

Validation: the cargo load of one trip (transport weights, 010) must fit the assigned carriers' capacity (`route:capacity-exceeded`); water cannot be sent to an outpost (outposts store no water, 010) (`route:water-to-outpost`).

## 2. Departures

A job checks active routes every **5 minutes** (scaled). A route **departs** when:

1. its departure rule holds (interval elapsed since the last departure, or threshold met);
2. its assigned carriers are **home and idle** at the origin (not on a trip, not under attack);
3. the player has a **free movement slot** (028);
4. something can be carried: for each resource, `send = min(amount, origin_stock − reserve)` (never negative), and the total is above 0.

The trip is a normal **transport movement** (010) along the 055 path, carrying `send` per resource with **all assigned carriers**, flagged with the route id. It can be intercepted like any transport. On arrival it unloads as a transport does (destination capacity; overflow and outpost water ride home); the carriers **return empty**.

When a condition fails, the departure is **skipped** and the reason recorded (« Transporteurs absents », « Aucune place de mouvement », « Rien à transporter », « Réserve atteinte »). Skips never pause the route; the next check tries again. A threshold route waits for its condition to hold again after each trip; an interval route counts from its last departure.

## 3. Assigned carriers

- Assigning reserves the troops: they stay in the origin garrison but are **unavailable** to every other movement, recruitment-free count and exchange reservation, like Bourse reservations of 035 (the availability audit subtracts route assignments). They still defend the origin when it is attacked.
- The garrison list shows « dont N sur une route ».
- Unassigning (editing the route) frees them at once if they are home; if on a trip, they are freed when they get back.
- Carriers lost in battle (during a trip or defending the origin) are removed from the route; a route with no carrier left is paused (« Plus de transporteurs »).
- Deleting a route frees its carriers (immediately if home, on return otherwise). A trip under way finishes normally.

## 4. Deliveries to an ally

- Allowed only to cities of the player's **current alliance members** (033); leaving the alliance, being expelled or the alliance dissolving **pauses** routes to former allies (« Plus allié »).
- On arrival the cargo goes into the ally's city stock up to its warehouse capacity; overflow rides home. The ally receives a **delivery report** (« Livraison de [TAG] Joueur : 20 000 plastique ») and an INFO radio message; the sender's route history records it.
- An ally can **refuse** routes from a given player (a setting in the alliance page, off by default); a refused route pauses (« Refusée par le destinataire »).

## 5. Failures

| Event | Effect |
| --- | --- |
| A trip loses a battle (attacked on the way or at an enemy-held destination) | Route **paused** (« Convoi perdu »), ALERTE radio message with « Voir le rapport » (the battle report). |
| Destination captured, abandoned or destroyed | Route paused (« Destination perdue »). |
| Origin captured, abandoned or destroyed | Route deleted; assigned carriers follow the usual rules of the lost settlement. |
| Skipped departure | Recorded in the history, no pause, no message. |

Resuming a paused route checks its definition again (carriers, alliance, endpoints).

## 6. API

| Method | Path | Notes |
| --- | --- | --- |
| `GET` | `/route` | The player's routes: definition, state and reason, next check, last 20 trips and skips. |
| `POST` | `/route` | Create. Errors: `route:invalid-origin`, `route:invalid-destination`, `route:not-ally`, `route:capacity-exceeded`, `route:water-to-outpost`, `route:carriers-unavailable`, `route:invalid-rule`. |
| `PUT` | `/route/:id` | Edit (same checks). |
| `POST` | `/route/:id/pause` / `/route/:id/resume` | Pause or resume. |
| `DELETE` | `/route/:id` | Delete. |
| `PUT` | `/alliance/route-refusals` | The viewer's list of players whose routes they refuse. |

Movements created by routes carry `route_id` in `GET /troop/movement` (list and get). WebSocket: `route:updated` (state change, departure, skip), ally `route:delivered`.

## 7. Web UI

- **Déplacements** panel (045, 057) gets a **« Routes »** tab: one row per route (origin → destination, cargo summary, carriers, departure rule, state, next departure or reason), with pause / resume, edit, delete; a row opens the route in the detail panel with its history (trips with delivered amounts, skips with reasons).
- **« Nouvelle route »** form: origin, destination (own settlements and allies' cities with coordinates), carriers to assign (count per carrier type, with the capacity), per-resource amount and reserve, departure rule, and a preview (load against capacity, travel time along the path, trips per day for an interval).
- Shortcuts: « Créer une route » on the outpost dashboard (prefilled origin, destination = nearest own city) and on the city dashboard.
- Movement rows of route trips show a small route icon and the route name.
- Radio: ALERTE on a lost convoy; INFO to the ally on a delivery.

## 8. Objectives, AI and existing systems

- Route trips count as transports for objectives (052: `transports_delivered`, `resources_transported`).
- The 016 / 058 AI keeps its own transport logic; using routes is a later option for 058.
- Guild board services (056) and exchange convoys (035) are unchanged.

## 9. Persistence

Migration (next free number):

- `route` (`id`, `player_id`, `name`, `origin_kind`, `origin_id`, `destination_kind`, `destination_id`, `cargo_json` (amount and reserve per resource), `rule_json`, `state`, `pause_reason`, `last_departure_at`, `created_at`).
- `route_carrier` (`route_id`, `troop_code`, `count`).
- `route_log` (`id`, `route_id`, `at`, `kind` (`trip` / `skip`), `detail_json`), last 20 per route kept.
- `movement.route_id` (nullable).
- `alliance_route_refusal` (`player_id`, `refused_player_id`).
- Job: `route.check` every 5 minutes (scaled).

## Outpost abandon ([`058`](../058-smarter-ai-players/spec.md))

Abandoning an outpost (058, `POST /outpost/:outpost_id/abandon`) ends its routes like a lost outpost: `onSettlementBattle` with the outpost as `captured` deletes the owner's routes leaving it and pauses the routes toward it (« Destination perdue »). The abandon is refused while own troops travel to the outpost, so no route trip is on its way there. System players do not set up routes.

## Testing

| Area | Tests |
| --- | --- |
| Definition | Allowed endpoint pairs; ally only while allied; water to an outpost refused; load against capacity; carriers at the origin. |
| Departures | Interval and both thresholds; `min(amount, stock − reserve)` per resource; skip reasons (carriers away, no movement slot, nothing to carry); interval counted from last departure; threshold re-armed after a trip. |
| Carriers | Reserved from other movements and exchange; still defend; freed on edit and delete (now or on return); losses remove them; no carrier left pauses. |
| Delivery | Unload rules as transports; overflow and outpost water ride home; ally stock credited, report and radio; refusal setting. |
| Failures | Lost battle pauses with ALERTE; destination lost pauses; origin lost deletes; resume re-validates. |
| UI | Routes tab, form preview, history, shortcuts, movement row icon. |

## Out of scope

Kept for later (player decision: « keep other ideas, build only resource routes for now »):

- Recurring **raids** and **spy missions** on a target, with stop rules.
- **Patrols** between own settlements and **rotating reinforcements** to allies.
- Recurring **expeditions** to sites of a type and **wreckage sweeps**.
- **Two-way** routes (cargo on the return trip).
- A separate route limit.

## Implementation notes

- **Domain** (`core/route/*`): `ResourceRoute` (endpoints by kind and id, carriers, cargo, rule, state, pause reason, last departure, `on_trip`), constants of §1 (name 40, interval 15 min – 7 days of game time, fill 10–100 %, check every 5 game minutes, history of 20) and the pure `RouteService`: input checks (`assertName`, `assertCargo`, `assertRule`, `assertCarriers` — carrier role only, guild carriers included), allowed endpoint pairs (`assertDestination`), `assertNoWaterToOutpost` (water cargo and a water threshold), `assertCapacity` (transport weights of 010 against the carriers, faction logistics bonus included), `computeSend` (`min(amount, stock − reserve)`, « Réserve atteinte » when a reserve holds a resource that is in stock, « Rien à transporter » otherwise), `fitToCapacity`, `originFillPercent`, `ruleHolds` (interval counted from the last departure, at once for a route that never left), `reconcileCarriers`. Errors `route:*` (§6, plus `route:not-found`, `route:invalid-name`, `route:invalid-cargo`, `route:refused`, `route:invalid-refusals`).
- **Commands** (`app/command/route/*`): `create`, `update` (same checks; state, last departure and trip kept), `state` (pause by the player, resume re-validating the whole definition, delete), `shared` (`validateRouteDefinition`, `destinationProblem`, `availableRouteCarriers`, `pauseRoutes`, `recordRouteSkip`, `route:updated` after commit), `check` (job), `hooks` (trip arrival and return, battles, alliance split, settling). `PUT /alliance/route-refusals` is `app/command/alliance/route-refusals.ts`. Query `app/query/route/list.ts`; handlers `web/handler/route/index.ts`.
- **Check** (`route.check`, `adapter/job-queue/route/check.ts`, ensured at boot, reschedules itself every 5 game minutes, at least every 5 s of real time): every active route in its own transaction. Order: origin gone or not owned → route deleted; destination problem → paused (`destination_lost` when the destination is gone, an outpost no longer owned, or a city of another faction — captures always cross factions —, `not_ally` for a city of the same faction whose owner is not an ally, `refused`); trip under way → an interval route that is due records « Transporteurs absents », a threshold route waits; rule; battle in progress on the origin → « Transporteurs absents »; carriers reconciled against what is available (losses); a free movement slot; `computeSend`; then `createTroopMovement` with `route_id` (a normal transport along the 055 path with every assigned carrier). A skip for the same reason as the previous history line only bumps its count and time.
- **Assigned carriers**: `route_carrier` rows count as reservations while the route's carriers are home (`on_trip` false): `ResourceRoutePort.reservedCarriers` (engine: `resource_route.listReservedInCell`) is added to the exchange reservations in `createTroopMovement` (except the route sending the trip), exchange placement and fills (`loadCityCarriers`), the exchange estimate and the troop list (`route_reserved`, « dont N sur une route »). They stay stationed and defend. After a battle on a cell, `applyBattleOutcomes` calls `onSettlementBattle`: a captured city or permanent outpost deletes the defender's routes leaving it and pauses every route toward it; otherwise the defender's routes leaving the cell are reconciled one after the other and a route left without carriers pauses (« Plus de transporteurs »). The check reconciles again before each departure.
- **Trips** (`movement.route_id`, kept on the carriers' return trip by `createReturnBaseTrip`): the transport finish skips the guild board for route trips, deposits in an own city or outpost as before, or (new deposit path `resolveRouteDepositTarget` in `movement/shared.ts`) in the city of a current ally who does not refuse the sender, up to its warehouses; otherwise the cargo rides home and the route pauses with the reason. No transport report and no return report for the owner: `onTripArrived` completes the history line (delivered amounts, outcome), the ally gets a `delivery` report (`report_delivery`: sender, route name; « Livraison alliée », `[TAG] Joueur`) and `route:delivered`. Objective counters `transports_delivered` / `resources_transported` are counted as for any transport. `onTripHome` (base finish) clears `on_trip`.
- **Lost convoy**: no rule of 010 / 024 lets a transport be fought on the way or at its destination today, so a trip can only vanish without its carriers coming home. The check detects it (`on_trip` set but no movement of the route left): the route pauses (« Convoi perdu »), its carriers are removed, and `route:updated` carries `pause_reason: convoy_lost` with `report_id: null`; the web radio is an ALERTE linking to the battle report when one is given, otherwise to the route.
- **Alliances**: leave, kick and dissolve call `onAllianceSplit` (routes between the departed and the remaining members pause, both directions); the check and the arrival also notice a former ally. Refusals (`alliance_route_refusal`) pause the refused players' routes toward the viewer's cities at once; resume and creation answer `route:refused`. `GET /alliance/mine` returns `route_refused_player_ids`.
- **Settling** an outpost into a city repoints its routes to the new city (`onOutpostSettled`).
- **Persistence**: migration `00033_resource_routes` (`route` with `on_trip`, `route_carrier`, `route_log`, `movement.route_id` on delete set null, `alliance_route_refusal`, `report_delivery`), Kysely types by hand, `PostgresResourceRouteRepository` (`Repository.resource_route`); report type `delivery`.
- **API** (§6): `GET /route` (`{ routes }`: endpoints with label, coordinates and the ally owner, carriers, capacity, cargo, rule, state and reason, `on_trip`, `next_departure_at` for an interval route, `next_check_at` from the pending job, last 20 history lines), `POST /route`, `PUT /route/:id`, `POST /route/:id/pause|resume` (each answers `{ route }`), `DELETE /route/:id`, `PUT /alliance/route-refusals`. `route_id` on `GET /troop/movement` (list and get), `route_reserved` on the troop lists, `delivery` on `GET /communication/report/:id`. WebSocket `route:updated` (`event`, `pause_reason`, `skip_reason`, `report_id`) and `route:delivered` to the ally. API client `client.route`, `RouteError`, route constants and types.
- **Web** (`modules/route/*`): « Routes » tab of the movements panel (`tab=routes`, count, rows with cargo, carriers and capacity, rule, state or next departure and the last skip, pause / resume, edit, delete); `detail=route:<id>` opens the route in the detail panel with its history (trips with delivered amounts and outcome, skips with reason and count); `route:new`, `route:new:<kind>:<id>` and `route:edit:<id>` open the form (origin among own cities and permanent outposts, destinations among own places and allies' cities with tag and coordinates, carriers per carrier type with the free count, amount and reserve per resource with water hidden toward an outpost, rule, preview of load against capacity, travel time and path from the movement estimate, trips per day). « Créer une route » on the city dashboard and on a permanent outpost's dashboard (movements card, origin prefilled; from an outpost the destination defaults to the nearest own city). Route trips show « ⟳ name » in the movement rows and « Route : name » in the movement detail. Radio: ALERTE « Convoi perdu sur la route … », INFO for the other game pauses and to the ally on a delivery. « Routes reçues » on the alliance page (one checkbox per member). Send wizard and map availability subtract `route_reserved`.
- **Tests**: server — `core/route/service.spec.ts`; `app/command/route/lifecycle.spec.ts` on an in-memory world (`app/test-support/route-world.ts`, real engine): endpoint pairs, ally only while allied, water to an outpost, capacity, carriers at the origin and free of exchange and other routes; reserved from manual movements, freed on edit and delete; losses removing carriers and pausing; departure with every carrier and `min(amount, stock − reserve)`; skips (carriers away with a count, no slot, nothing to carry, reserve); interval from the last departure; origin fill and destination thresholds re-armed after a trip; delivery with overflow riding home, no reports, history and counters; ally credited with report and `route:delivered`; refusal; lost convoy; captured destination and origin; endpoints lost at the check; alliance split and resume; pause and resume; the list query. `adapter/database/repository/resource-route.spec.ts` (migration SQL up / down, reservation query, history lines). Handler specs updated for `route_id` and `route_reserved`. Web — `modules/route/{format,form,routes-tab}.test.ts(x)` (labels, preview, destinations, prefill, capacity and water guards, tab rows, detail history, row icon, radio), `location/dashboard/cards.test.tsx` (shortcut link); fixtures of five web tests gained `route_id`, `route_reserved` or `route_refused_player_ids`; `player/links.test.tsx` mocks the route hooks.
- **Exercised** on a scratch copy of the local database (`eoneom_061_check`, dropped afterwards), server on port 3100 with `GAME_TIME_SCALE=500`: `00033` applied at boot; three players signed up, then (on the copy) one player got a second city, a permanent outpost, carriers and stock, and an alliance with another. Created an outpost → city route (reserve 2 000), a city → city route with a reserve of 55 000, a route to the ally's city, a city → own outpost threshold route (« destination < 5 000 champignon ») and an outpost → city route; the errors `route:water-to-outpost`, `route:carriers-unavailable`, `route:capacity-exceeded`, `route:invalid-rule` (60 s), `route:invalid-origin` (an ally's city) and `route:not-ally` came back. Departures were observed every check with full warehouses unloading 0 and the overflow riding home, skips « Réserve atteinte » (× 7 on one line) and « Transporteurs absents », and with five manual movements filling the cap « Aucune place de mouvement ». With routes home, the garrison read `route_reserved: 5` and a manual transport of 6 of 10 carriers answered `troop:not-enough-troops` while 5 left; deleting a route freed its carrier at once (`route_reserved` 5 → 4) and deleting a route during its trip left the trip to finish, its carriers back home and free. No transport or return report reached the owner; the ally got `delivery` reports (`[RTE] RouteA… · route name`, water credited). The ally's refusal paused the route (`refused`), resume answered `route:refused`, clearing the refusal let it resume; the ally leaving the alliance paused it (`not_ally`) and resume answered `route:not-ally`. Deleting a trip's movement and troops in the copy paused the route at the next check (`convoy_lost`). An origin-fill route (50 %) left on its threshold after an edit; `GET /troop/movement` and `GET /troop/movement/:id` carried the trip's `route_id`. `down` then `up` of `00033` ran cleanly. The shared `eoneom` database was not migrated.

## Follow-ups

- **Lost convoy with a battle report**: transports cannot be attacked on the way (010 / 024) nor fight at their destination, so « Convoi perdu » comes from the check noticing a vanished trip and its ALERTE has no battle report to open. When interception exists, it should call the route hooks with the report id (`route:updated` already carries `report_id`).
- **Losses on the way**: a trip's carriers are compared with the assignment only through the reconciliation before a departure; carriers lost during a trip (impossible today) would be removed then, not at once.
- **Edit without a name** resets the name to the default « Origine → Destination » (the web form always sends the current name).
- **Delivery reports after `down`**: reverting `00033` drops `report_delivery` but leaves the `delivery` rows of `report`.
- **Per-type capacity in the form**: the troop list carries no unit capacity, so the form shows the total capacity of the selection from the movement estimate, not a capacity per carrier type.
- **Visual pass**: the « Routes » tab, the form, the detail panel and the shortcuts were checked through tests and the build only, not in a browser.

## Evidence index

| Area | Path |
| --- | --- |
| Domain | `apps/server/src/core/route/{constant,error,type,service}.ts` |
| Commands / queries / job | `apps/server/src/app/command/route/{create,update,state,check,hooks,shared}.ts`, `apps/server/src/app/command/alliance/route-refusals.ts`, `apps/server/src/app/query/route/list.ts`, `apps/server/src/adapter/job-queue/route/check.ts`, `apps/server/src/adapter/job-queue/{job-queue,register-workers}.ts`, `apps/server/src/app/port/job-queue.ts`, `apps/server/src/index.ts` |
| Port | `apps/server/src/app/port/resource-route.ts`, `apps/server/src/adapter/resource-route/{engine,neutral}.ts`, `apps/server/src/adapter/factory.ts`, `apps/server/src/test-support/vitest-setup.ts` |
| Transport and earlier slices | `apps/server/src/app/command/troop/movement/{create,shared}.ts`, `apps/server/src/app/command/troop/movement/finish/{transport,base}.ts` (ally deposit, route flag, no reports), `apps/server/src/app/command/combat/apply-battle-outcomes.ts`, `apps/server/src/app/command/alliance/depart.ts`, `apps/server/src/app/command/city/settle.ts`, `apps/server/src/app/command/exchange/place.ts`, `apps/server/src/app/query/exchange/estimate.ts`, `apps/server/src/app/query/troop/list.ts`, `apps/server/src/app/query/communication/report/get.ts`, `apps/server/src/core/troop/{service,movement/entity}.ts`, `apps/server/src/core/communication/value/report-type.ts`, `apps/server/src/core/events.ts`, `apps/server/src/app/event-bus.ts`, `apps/server/src/web/ws.ts` |
| Persistence | `apps/server/src/adapter/database/migrations/00033_resource_routes.ts`, `apps/server/src/adapter/database/types.ts`, `apps/server/src/adapter/database/repository/{resource-route,movement,index}.ts`, `apps/server/src/app/port/repository/{resource-route,generic}.ts` |
| HTTP | `apps/server/src/web/handler/route/index.ts`, `apps/server/src/web/router.ts`, `apps/server/src/web/handler/troop/{list/mapper,movement/list,movement/get}.ts`, `apps/server/src/web/handler/alliance/get.ts`, `apps/server/src/web/handler/communication/report/get.ts` |
| API client | `packages/api-client/src/endpoints/route/{shared,index}.ts`, `packages/api-client/src/{index,events}.ts`, `packages/api-client/src/endpoints/troop/{list/shared,movement/list,movement/get}.ts`, `packages/api-client/src/endpoints/alliance/mine.ts`, `packages/api-client/src/endpoints/communication/report/get.ts` |
| Web | `apps/web/src/modules/route/{hooks,format,form,details,table,refusals,ws-listener}.ts(x)`, « Routes » tab in `apps/web/src/modules/movement/{page,list/sort,list/table,list/row,details/index}.tsx`, `apps/web/src/ui/shell/detail.ts`, `apps/web/src/modules/location/dashboard/movements-card.tsx`, `apps/web/src/modules/{city,outpost}/dashboard/index.tsx`, `apps/web/src/modules/troop/list/index.tsx`, `apps/web/src/modules/movement/send/index.tsx`, `apps/web/src/modules/map/page.tsx`, `apps/web/src/modules/alliance/{my-alliance,page}.tsx`, `apps/web/src/modules/communication/report/{details,translations}.ts(x)`, `apps/web/src/helpers/error-translations.ts`, `apps/web/src/modules/auth/hooks.ts`, `apps/web/{tsconfig.json,vite.config.ts}` (`#route`) |
| Tests | `apps/server/src/core/route/service.spec.ts`, `apps/server/src/app/command/route/lifecycle.spec.ts`, `apps/server/src/app/test-support/route-world.ts`, `apps/server/src/adapter/database/repository/resource-route.spec.ts`, `apps/server/src/web/handler/troop/{list/city,list/outpost,movement/get,movement/list}.spec.ts`, `apps/web/src/modules/route/{format,form,routes-tab}.test.ts(x)`, `apps/web/src/modules/location/dashboard/cards.test.tsx` |
| Docs | `CONTEXT.md`, [`specs/README.md`](../README.md), « Resource routes » sections in [`010`](../010-troop-movement-combat/spec.md), [`028`](../028-command-center-shelter/spec.md), [`033`](../033-alliances/spec.md), [`035`](../035-faction-exchange/spec.md), [`045`](../045-movements-revamp/spec.md), [`052`](../052-quests-and-achievements/spec.md), [`057`](../057-game-shell/spec.md) |

## Assumptions (confirm on review)

1. Departure check every **5 minutes**; interval between **15 min and 7 days**.
2. Thresholds: **origin ≥ N % full** (fullest of plastic and mushroom) or **destination stock of a resource below N**.
3. A trip always uses **all assigned carriers**.
4. Assigned carriers still **defend** the origin.
5. Allies can **refuse** routes from a player (off by default).
6. Route trips do not send a transport report to the owner; the route history replaces it (the ally still gets a delivery report).
7. No limit on the number of routes beyond the movement cap.
8. Origin lost → route deleted; destination lost or alliance ended → route paused.

## UI consistency (slice 067)

Endpoints are `RouteEndpointLabel`s (ally owner as `PlayerLink`, city name, coordinates link, « Lieu disparu »); cargo, history and thresholds show resource icons; the form options use « (x, y) » and its amount fields use `ResourceLabel`; delete uses the in-place `ConfirmButton`.

## Halte, redirection et interception (slice 068)

A halted or redirected trip leaves its route (pause `convoy_diverted`, carriers removed); losses on the way remove carriers at once; a trip wiped out pauses the route. The « Losses on the way » follow-up is resolved; « Lost convoy with a battle report » is half resolved: the battle now exists, but the pause does not yet carry its `report_id`. See [`068`](../068-halt-and-interception/spec.md).

## Occupation, milice et révolte (slice 070)

Routes no longer change hands; no route trip may start from an occupied place. See [`070`](../070-occupation/spec.md).

## Entretien des troupes (slice 077)

Assigned carriers lost to Desertion are reconciled by `route.check` like losses. « Démobiliser » never takes Assigned carriers. See [`077`](../077-troop-upkeep/spec.md).
