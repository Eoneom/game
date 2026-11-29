# Slice 061 — Resource routes: recurring transports

**Status**: Planned.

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

## Vocabulary (to add to `CONTEXT.md` on implementation)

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

## Evidence index (expected paths)

| Area | Path |
| --- | --- |
| Domain | `apps/server/src/core/route/*` |
| Commands / queries / job | `apps/server/src/app/command/route/*`, `apps/server/src/app/query/route/*`, `route.check` job |
| Transport | `apps/server/src/app/command/troop/movement/finish/transport.ts` (ally delivery, route flag) |
| Web | `apps/web/src/modules/route/*`, « Routes » tab in `modules/movement/*` |

## Assumptions (confirm on review)

1. Departure check every **5 minutes**; interval between **15 min and 7 days**.
2. Thresholds: **origin ≥ N % full** (fullest of plastic and mushroom) or **destination stock of a resource below N**.
3. A trip always uses **all assigned carriers**.
4. Assigned carriers still **defend** the origin.
5. Allies can **refuse** routes from a player (off by default).
6. Route trips do not send a transport report to the owner; the route history replaces it (the ally still gets a delivery report).
7. No limit on the number of routes beyond the movement cap.
8. Origin lost → route deleted; destination lost or alliance ended → route paused.
