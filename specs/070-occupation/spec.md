# Slice 070 — Occupation, milice et révolte

**Status**: Implemented on `main` (slice 070): migration `00043_occupation` (`occupation`, militia and répit columns on `city` / `outpost`, `movement.attack_mode`, `revolt` / `liberation` battle contexts, `report_occupation`, `report_occupation_sabotage`, `cities_captured` renamed `occupations`) and the boot step `ensureMilitiaFull`; the militia in every settlement battle; « Piller » / « Occuper »; occupations with tribute, resistance, sabotage, revolts and liberations; the répit; the AI policy of §8; the reports, events and radio of §9; the HTTP routes of §10; and the web UI of §11. The c271f4f2 capture roster code is gone (migration `00040` stays). See [Implementation notes](#implementation-notes).

**Index**: Occupation, milice et révolte: settlements are occupied, never taken; tribute, resistance, revolts and a civil militia

## Summary

Today a won battle on a city or a permanent outpost **takes it**: [`024`](../024-player-combat-pvp/spec.md)'s outcomes matrix transfers ownership, destroys every defender unit still standing, deletes the defenses and the queues. A player whose only city falls loses access to the game. That happened on the live alpha on 2026-12-03: a city defended only by workers and scouts fell in one round to ten combat units. Its 146 non-combat units were destroyed, and the owner was left with no city at all. The admin had to give the city back by hand.

This slice replaces capture with **occupation**, and gives every settlement a minimum defense:

1. **No settlement changes hands any more.** Cities and permanent outposts are **occupied**, never taken. The owner keeps the place, its buildings, its research, its stock and its non-combat units, and keeps playing.
2. **« Piller » or « Occuper »**: an attack on a city or a permanent outpost carries an **attack mode** chosen at send time.
   - A won raid loots the stock and everyone goes home.
   - A won occupation leaves the attacker's army in place as the **occupation garrison**.
3. **Tribute**: while it occupies, the occupier skims a share of the place's production into a **tribute stock** held by the garrison. It must haul that stock home with carriers, and the convoys can be intercepted (068).
4. **Résistance and révolte**: the occupied population resists.
   - A **resistance gauge** rises over time, and faster when the garrison is too small.
   - **Sabotage** kills part of the garrison every hour, so the occupier must keep reinforcing.
   - The owner can launch a **revolt** at any moment: the militia, boosted by the resistance, plus the combat units the owner recruited in secret, against the garrison.
   - A full gauge starts the revolt by itself.
   - The owner, **their allies** and any player of their faction can also **liberate** the place by attacking the garrison from outside.
5. **Milice**: every city has a civil defense proportional to its **development** (building points), and every permanent outpost has a small one. It fights in every defense of the place, holds the position like an armed defense, and regrows after losses. Ten units can no longer walk into a developed city: a raid or an occupation needs a real army.
6. **Répit**: a liberated place cannot be occupied again for 24 h. It can still be raided.

**Depends on**:
- [`006`](../006-city-lifecycle-gathering/spec.md) (gathering);
- [`010`](../010-troop-movement-combat/spec.md) (movements, return trips);
- [`012`](../012-communication-reports/spec.md) (reports);
- [`017`](../017-realtime-websocket/spec.md) (events);
- [`018`](../018-app-composition-jobs/spec.md) (jobs);
- [`024`](../024-player-combat-pvp/spec.md) (battles, outcomes, loot);
- [`028`](../028-command-center-shelter/spec.md) (shelter, queues);
- [`029`](../029-city-defenses/spec.md) (defenses);
- [`030`](../030-intelligence/spec.md) (spying, Détection);
- [`033`](../033-alliances/spec.md) (reinforcements);
- [`034`](../034-rankings/spec.md) (building points, military value);
- [`044`](../044-world-map-revamp/spec.md) / [`057`](../057-game-shell/spec.md) (map, radio);
- [`045`](../045-movements-revamp/spec.md) (send wizard);
- [`048`](../048-battle-wreckage/spec.md) (wreckage);
- [`050`](../050-relics/spec.md) (relics);
- [`052`](../052-quests-and-achievements/spec.md) (achievements);
- [`053`](../053-world-events/spec.md) (hordes);
- [`054`](../054-player-profiles/spec.md) (battle record);
- [`058`](../058-smarter-ai-players/spec.md) (AI);
- [`060`](../060-terraforming/spec.md) (terraforming);
- [`061`](../061-resource-routes/spec.md) (routes);
- [`064`](../064-fog-and-reconnaissance/spec.md) (vision);
- [`065`](../065-territory/spec.md) (territory);
- [`067`](../067-ui-consistency/spec.md) (shared components).

**Must land after [`068`](../068-halt-and-interception/spec.md)**: returning armies halt at the door of an occupied home as 068 posts, and tribute convoys are interceptable.

## Decisions (locked)

Owner decisions (2026-12-03): the original request (« owner »), the design questions (« owner, design ») and the review of this spec (« owner, review »). Rows marked « spec » are choices this spec made where the owner left things open; the owner confirmed them on review with their numbers, listed under [Numbers confirmed on review](#numbers-confirmed-on-review).

| Topic | Decision |
| --- | --- |
| No capture (owner) | Cities are **only occupied**, never taken. A player always keeps their cities and their access to the game. |
| Attack mode (owner, design) | An attack on a city or a permanent outpost is sent as **« Piller »** (raid: on a win, carriers loot and every survivor goes home) or **« Occuper »** (on a win, the survivors stay as the occupation garrison). Field stacks and temporary camps keep 024's outcomes. |
| Tribute (owner, design) | The occupier receives a share of the occupied place's production as a **tribute stock** held by the garrison, to be **hauled home with carriers** (068 can intercept the convoy). Tribute not hauled when the occupation ends goes back to the place's stock. |
| Resistance (owner, design) | A **resistance gauge** rises over time, faster when the garrison is below the required strength. Hourly **sabotage** kills part of the garrison in proportion to it, so the occupier must reinforce constantly. The owner may launch a **revolt** at any time (militia boosted by resistance, plus the owner's units recruited during the occupation). A full gauge starts the revolt automatically. |
| Militia strength (owner, design) | **Strong**: one basic-unit equivalent per **50 building points** of the city. Floor 10. Regrows after losses, fights hordes too. |
| Permanent outposts (owner, design) | **Occupied too**, under the same rules as cities; they never change hands. Temporary camps are still destroyed by a won attack (024). |
| Non-combat units (owner, design) | The defender's **non-combat units survive** a lost battle: workers, scouts and carriers stay in the place and keep working. Only combat losses count. |
| Owner during occupation (owner, design) | Building, research, trade, routes and terraforming continue. **Combat units cost twice as much**, wait hidden in the place, and join the next revolt or liberation. **No new defenses** during the occupation. |
| Duration (owner, design) | **No maximum duration** (resistance and sabotage make a long occupation expensive). After a liberation the place enjoys a **24 h répit**: no occupation, raids allowed. |
| Development (spec) | A city's development is its **building points**, 034's measure (`RankingService.points(Σ buildingValue)`), so the militia follows what the city cost to build, not a raw sum of levels. |
| Occupation policies (spec) | The occupier picks a **tribute policy**: « Légère » 15 %, « Normale » 25 % (default), « Lourde » 40 %. A heavier tribute makes the resistance grow faster. |
| Liberation (owner, review) | The owner, **their allies** (alliance members) and any other player of the owner's faction may attack the garrison. The attack triggers a revolt in the same battle: the arriving army fights alongside the militia and the hidden units. |
| Occupation limit (owner, review) | **None**: a player may hold any number of occupations. Every garrison must be reinforced against sabotage anyway, so the attrition is what bounds how many a player can hold. |

## Vocabulary (to add to `CONTEXT.md` on implementation)

| Term | Meaning |
| --- | --- |
| **Occupation** | A hostile army holding a city or a permanent outpost after a won « Occuper » attack. The place keeps its owner. |
| **Occupier** (*occupant*) | The player whose garrison holds an occupied place. |
| **Owner** (*propriétaire*) | The player who owns the place, occupied or not. Never changes. |
| **Occupation garrison** (*garnison d'occupation*) | The occupier's troops stationed on the occupied place (and their allies' reinforcements). |
| **Attack mode** (*mode d'attaque*) | « Piller » or « Occuper », chosen when attacking a city or a permanent outpost. |
| **Milice** (*militia*) | A settlement's civil defense: a number of militia units derived from its development, which fights in every defense of the place and regrows. It is not a troop: it never moves, costs nothing and cannot be recruited. |
| **Development** (*développement*) | A city's building points (034). |
| **Tribute** (*tribut*) | The share of an occupied place's production set aside for the occupier, held as a tribute stock until carriers haul it away. |
| **Tribute policy** (*politique de tribut*) | « Légère », « Normale » or « Lourde »: the share taken, and how fast it angers the population. |
| **Résistance** | The gauge, 0 to 100, of an occupied population's hostility. |
| **Required garrison** (*garnison requise*) | The garrison power that keeps the resistance from rising faster: the militia's full power. |
| **Sabotage** | The hourly losses resistance inflicts on an occupation garrison. |
| **Révolte** | The battle between the insurgents (militia, hidden units) and the garrison, launched by the owner or by a full gauge. |
| **Libération** | An attack by the owner, their allies or another player of their faction on an occupation garrison, fought as a revolt with outside help; also the end of an occupation that frees the place. |
| **Répit** | The 24 h after a liberation during which the place cannot be occupied. |

*Avoid*:
- « capture », « prise », « conquête » for cities and outposts: nothing changes hands any more;
- « annexion »;
- « vassal »;
- « loyauté » or « moral » for the resistance;
- « garde civile » for the militia;
- « siège » (not a mechanic).

The 024 field-cell « occupy » outcome (attacker survivors staying on a field cell) is not an occupation: it is a post (068).

## 1. Milice

### 1.1 Size

| Place | Full militia |
| --- | --- |
| City | `max(MILITIA_MIN, floor(building_points / MILITIA_POINTS_PER_UNIT))` = `max(10, floor(points / 50))` |
| Permanent outpost | `MILITIA_OUTPOST` = 10 |
| Temporary camp | None |

`building_points` is the city's own building value in 034 points (`RankingService.points(Σ RankingService.buildingValue)`), recomputed when a building level finishes.

On 2026-12-03 the four live alpha cities had 1,806 to 2,538 building points: 36 to 50 militia. A new city has 10.

### 1.2 Combat

- **Stats**: one militia unit has **attack 10, life 14**. That is a basic combat unit; a Légionnaire has 11 / 15. It has no troop class, so no counter bonus applies to it or from it.
- **Modifiers**: the militia takes the place's defender modifiers that do not depend on troops: terrain (055 §7) and fortification (Enceinte, 029). It takes no faction troop bonus, such as the Bastion's « garrison » modifier, which stays on its troops.
- **Battle presence**: it counts as an **armed presence** in `resolveBattleWinner`, like combat troops and armed defenses. While militia stands, the defender holds the place.
- **Target priority**: it is targeted like a combat troop line (024 target priority, after troops of the same priority).
- **Battle state**: a new stack kind `militia` (`{ kind: 'militia', count }`) in `state_json`. Battle reports and spy reports show it as « Milice ».
- **Hordes** (053) fight it like any defender, and wave sizing counts it (see [Updates](#updates-to-other-specs)).
- **Occupied place**: the militia does **not** defend the garrison. It fights on the insurgent side ([§5](#5-révolte-and-libération)).

### 1.3 Losses and regrowth

- Militia lost in battle comes back linearly to full over **6 h of game time** (`MILITIA_RECOVERY_MS`, scaled).
- Stored as `militia_count` plus `militia_updated_at` on `city` and `outpost`. The current value is `min(full, militia_count + full × elapsed / MILITIA_RECOVERY_MS)`, read at battle start and written back with the losses.
- A city whose development grows gets the larger full value at once; the missing part regrows at the same rate.
- The militia keeps regrowing during an occupation: the population recovers and resists.

### 1.4 What it is not

It never moves, costs nothing, is never looted, and has no upkeep. It is not in rankings or in military value (034): killing militia credits no resource value. In the battle record (054) it is not counted in « units destroyed », « units lost » or battle value.

## 2. Attack modes

### 2.1 Choice

`movement.attack_mode`: `raid` | `occupy`, required for an `attack` on a city or a permanent outpost, and null otherwise.
- The send wizard asks for it in the order step: « Piller » (default) / « Occuper ».
- The estimate (`/troop/movement/estimate`) returns `occupation_allowed` and its refusal reason.

« Occuper » is refused at send time, with an error, when:

| Error | Case |
| --- | --- |
| `occupation:immune` | The target is in its répit ([§7](#7-répit)). |
| `occupation:no-combat-unit` | Already required by 024 for any attack. |

If the condition appears while the attack travels, an « Occuper » attack that wins **resolves as a raid** and the report says why (« Occupation impossible : la ville est en répit »).

### 2.2 Outcomes matrix (replaces 024's rows for cities and permanent outposts)

| Target | Attacker wins, « Piller » | Attacker wins, « Occuper » | Attacker loses | Draw |
| --- | --- | --- | --- | --- |
| **City** | Loot with carriers (024 ratios, 028 shelter); 048 haul with the capacity left; **every** attacker survivor goes home with loot and haul (the 048 return trip, extended to combat troops). | Occupation starts ([§3](#3-occupation)). No loot. 048 haul goes into the tribute stock. Every attacker survivor stays as the garrison. | Retreat (unchanged). | Retreat (unchanged). |
| **Permanent outpost** | Same as the city. | Same as the city. | Unchanged. | Unchanged. |
| **Temporary camp** | Unchanged (destroyed, loot, hold the cell). | No mode. | Unchanged. | Unchanged. |
| **Field stack** | Unchanged. | No mode. | Unchanged. | Unchanged. |

On any attacker win against a city or permanent outpost:
- Combat losses apply as fought.
- **The defender's non-combat stacks that survived stay** where they are: civilians, scouts and carriers, owner's.
- Allied reinforcements' non-combat survivors go home to their owner's nearest city.
- **Unarmed defenses that survived** (ramparts, shields, mycelium walls, barbed wire, and so on) **stay**, inactive during an occupation.
- Nothing is deleted with the defeat: no queue, no defense row, no exchange order, no route.
- Mycelium regrowth (036) follows the defender-held rule: no regrowth on a loss.

A win needs the defender to have **no armed presence left**: troops, armed defenses **and militia**.

## 3. Occupation

### 3.1 Start

When an « Occuper » attack wins:

1. An `occupation` row is created. It holds:
   - the location (kind, id, cell);
   - the owner, the occupier and `started_at`;
   - `resistance` = **10** (`RESISTANCE_START`) and `resistance_at`;
   - `policy = 'normal'`;
   - the tribute stock (zero, plus the 048 haul);
   - `sabotage_carry` = 0 and `revolt_cooldown_until` = null.
   
   There is at most one open occupation per location (partial unique index on `(location_kind, location_id) WHERE ended_at IS NULL`).
2. Every attacker survivor stays on the cell as a stationary stack (`movement_id` null): carriers too, for the tribute.
3. Relic theft roll (050), with the formula used on capture today, carriers included. A stolen copy goes to the occupier as in 050.
4. The place's terraforming project is **paused** (060), not cancelled.
5. The owner's **defense build queue is frozen**: no progress, no new rows. The active batch resumes where it stopped after the liberation.
6. Reports, events and radio ([§9](#9-reports-events-and-radio)).

### 3.2 The garrison

- The garrison is every combat troop of the occupier on the cell, plus the reinforcements of the occupier's alliance members (033), who may send `reinforce` movements to an allied occupation.
- **Power**: `garrison_power = Σ count × (attack_capacity + life)` over its combat stacks (`life` = `life_capacity ?? defense_capacity`, 024). No modifiers; this is a readable number, not a battle forecast.
- **Required garrison**: `required_power = full_militia × (10 + 14)`, the militia's full power. Example: a 2,538-point city, 50 × 24 = 1,200, about 46 Légionnaires.
- **Coverage**: `c = garrison_power / required_power`.
- The occupier sends troops in with `reinforce` (own garrison) or any movement whose destination is the occupied place. They join the garrison on arrival.
- Garrison troops may leave with **any order from the cell**: the occupied place is an origin for the occupier, like a post (068).
- An occupation holds **no movement slot**, and a player may hold any number of occupations.
- When the garrison has **no combat unit left** (departures, sabotage), the occupation ends at once (`abandoned`). Its remaining carriers go home and the tribute stock returns to the place ([§6](#6-end-of-an-occupation)).

### 3.3 The owner during the occupation

The owner keeps the place and plays it normally, with these exceptions:

| Area | Rule |
| --- | --- |
| Production | `(100 % − policy share)` reaches the place's stock; the policy share goes to the tribute stock ([§4](#4-tribute)). |
| Recruitment | **Combat units cost twice the resources** (same duration). They stay on the cell, **hidden** from the occupier, and **cannot leave** (`occupation:units-confined`). They fight in the next revolt or liberation. Non-combat units: normal cost, may leave. |
| Defenses | No new batch or queue row (`occupation:defenses-blocked`). The frozen queue resumes after the liberation. Existing defenses are inactive: they do not fight for the garrison, nor in a revolt. |
| Buildings, research, exchange, routes | Unchanged. Exchange convoys and route trips leave and arrive normally (non-combat units). |
| Arrivals | Non-combat movements of the owner and their allies arrive normally. **Combat units** heading to the occupied place (return trips, transfers, alliance reinforcements) **halt on the last cell before it** as a 068 `halt` post (with their cargo) and raise a radio line « Ville occupée : vos troupes attendent aux portes ». From there the owner, or the ally whose troops they are, may « Libérer ». |
| Relics | Copies held in the occupied place have their effects **suspended** until the liberation (050); a running study pauses. |
| Territory (065) | Unchanged: the owner keeps the claim and its alerts; the occupier claims nothing. |

### 3.4 The occupier's view and vision

- The occupier sees the place's stock, buildings and non-combat units. They do not see the owner's hidden combat units: a 030 spy mission reveals them.
- The garrison gives the occupier **vision radius 1** around the place, and maps the place's 3-cell disc at the start (064).
- The owner sees the garrison (it stands in their city): its stacks and power.

## 4. Tribute

### 4.1 Accrual

At every gathering tick of the occupied place (006 for cities, 011 for outposts):
- the policy share of each produced resource goes to the occupation's tribute stock instead of the place's stock;
- this covers plastic, mushroom, plasma and water (outposts produce only plastic and mushroom);
- energy is not a stock and is not taxed.

| Policy | Share | Resistance base per hour |
| --- | --- | --- |
| « Légère » (`light`) | 15 % | +1 |
| « Normale » (`normal`, default) | 25 % | +2 |
| « Lourde » (`heavy`) | 40 % | +4 |

The occupier changes the policy at any time (`POST /occupation/:id/policy`). The new share applies from the next tick.

The tribute stock is **capped at 24 h of tribute** at the current production and policy (`TRIBUTE_CAP_HOURS`). Beyond the cap, the share stays in the place's stock: the occupier must haul regularly.

### 4.2 Hauling

« Rapatrier le tribut » (`POST /occupation/:id/haul`):
- the occupier picks **carriers of the garrison** and a destination: an own city or permanent outpost;
- a `transport` movement leaves with as much tribute as the carriers hold (024 order: plastic, mushroom, plasma, water);
- the movement is an ordinary convoy: 068 can intercept or ambush it, and it delivers into the destination stock (warehouse overflow rules unchanged).

Carriers come into the garrison with any movement to the place (`reinforce`), so a regular supply of carriers is part of holding an occupation. A 061 route cannot start at an occupied place (v1).

## 5. Révolte and libération

### 5.1 Resistance

`resistance` moves continuously. Every `OCCUPATION_TICK_MS` (10 min of game time, scaled) the job applies the elapsed time:

```
growth per hour = policy_base
                + 10 × max(0, 1 − c)              shortfall: an undersized garrison angers faster
                − 1.5 × min(1, max(0, c − 1))     a garrison up to twice the requirement calms
resistance = clamp(resistance + growth × hours, 0, 100)
```

Examples:

| Policy | Coverage | Growth per hour |
| --- | --- | --- |
| « Normale » | 1 | +2 (about 45 h from 10 to 100) |
| « Normale » | 0.5 | +7 (about 13 h) |
| « Légère » | 2 | −0.5 (resistance falls) |
| « Lourde » | 2 | +2.5 |

### 5.2 Sabotage

Every tick, the garrison loses combat units at the hourly rate `max(0.5 %, resistance / 100 × 4 %)` of its combat units.
- At resistance 10 that is 0.5 %/h, about 11 % a day; at 50 it is 2 %/h, about 38 % a day.
- The fraction is carried over in `sabotage_carry`, so small garrisons lose whole units at the right pace, deterministically.
- Losses are taken from the largest stacks first; allied reinforcements are included.
- Sabotage never touches carriers.
- There is always some attrition, even at zero resistance: holding a place means reinforcing it.

Sabotage losses:
- count in the occupier's « units lost » (054);
- credit nobody's military value;
- are summed in one report every 6 h (`occupation_sabotage`).

### 5.3 Revolt

**Triggers:**
- **The owner**: « Se révolter » (`POST /occupation/:id/revolt`, with a combat strategy), at any time outside the cooldown (`occupation:revolt-cooldown`).
- **Automatic**: when `resistance` reaches 100, in the tick that crosses it. The strategy is the place's `default_combat_strategy`.

**Sides:**

| Insurgents (attacker side) | Garrison (defender side) |
| --- | --- |
| Militia: current count × `(1 + resistance / 100)`, rounded down. At 100 the population fights at double strength. | Every combat stack of the garrison, the occupier's allies included. |
| The owner's hidden combat units on the cell. | Strategy: the one of the « Occuper » attack, kept on the occupation, changeable by the occupier. |
| (Liberation only) the arriving army ([§5.4](#54-liberation)). | |

**Battle:**
- It is fought like any 024 battle: five rounds, same algorithm.
- **No terrain and no fortification** on either side (street fighting).
- It resolves at once (`COMBAT_ROUND_INTERVAL_MS` = 0).

**Outcomes:**

| Result | Effect |
| --- | --- |
| Insurgents win (no armed garrison presence left) | **Liberation** ([§6](#6-end-of-an-occupation)). The garrison's carriers go home empty. |
| Draw (both still stand after 5 rounds) | The occupation goes on. `resistance −20`. Cooldown 12 h. |
| Garrison wins | The insurgent units are dead and militia losses apply (regrowth as usual). `resistance −40` (repression). Cooldown **12 h** (`REVOLT_COOLDOWN_MS`, not scaled). |

Both players get a battle report (`context: 'revolt'`).

### 5.4 Liberation

The owner, **their allies** (alliance members) and any other player of the owner's faction may send an `attack` to the occupied place. No attack mode is needed: its order is « Libérer ».
- On arrival, the battle is a **revolt**: the arriving army joins the insurgents with its own strategy, and the cooldown does not apply.
- A win liberates the place, a draw sends the arriving army back (retreat), and a loss applies the outcomes above to the insurgents.
- Every participant gets the battle report.

A player of a **third faction** (hostile to both) may attack an occupied place too.
- The militia stays out of it, so the battle is the third party against the garrison only.
- Win with « Occuper »: the occupation **passes** to the winner. The resistance is kept, and the old tribute stock returns to the place.
- Win with « Piller »: the winner loots the place's stock, and the old occupation ends as `garrison_destroyed`, which frees the place (répit).

Same-faction players of the occupier cannot attack the occupied place (`combat:same-faction-attack`): it is their ally's garrison. They may reinforce it if they are in the occupier's alliance.

## 6. End of an occupation

| Reason | When |
| --- | --- |
| `revolt` | Insurgents won a revolt. |
| `liberated` | A liberation attack won. |
| `abandoned` | The garrison has no combat unit left. |
| `withdrawn` | The occupier lifted it: « Lever l'occupation », every garrison troop goes home with as much tribute as its carriers hold. |
| `garrison_destroyed` | A third-faction raid beat the garrison. |
| `replaced` | A third-faction occupation took over (no répit). |

On every end:
- the tribute stock left returns to the place's stock (up to warehouse capacity; the excess is lost, as in 048 for water);
- the frozen defense queue, the terraforming project and the relic effects resume;
- the owner's hidden units become ordinary troops;
- the row keeps `ended_at` and `end_reason`.

Every end except `replaced` starts the **répit**.

## 7. Répit

`occupation_immune_until` on `city` and `outpost` = end + **24 h** (`OCCUPATION_IMMUNITY_MS`, not scaled, as 064's and 068's 24 h limits).
- During the répit, « Occuper » is refused at send time (`occupation:immune`), and resolves as a raid if it arrives anyway.
- Raids are allowed.
- The map and the send wizard show « En répit jusqu'à HH:MM ».

## 8. AI and system players (058)

| Player | Rule |
| --- | --- |
| Alpha (`may_capture` becomes `may_occupy`) | Occupies a city only when the attack army is at least 1.5 × the target's required power, with carriers. It reinforces when coverage < 1.2, hauls tribute every 6 h, uses « Légère » above resistance 60, and lifts the occupation when resistance > 85 with coverage < 1. |
| Every AI | « Piller » becomes a target kind for cities and permanent outposts. This is 058's missing raid mode: Harrow raids cities. |
| AI as owner | Launches a revolt when the insurgent side's power is at least 1.2 × the garrison's power. It sends liberation attacks from its other cities, and recruits hidden units when its stock allows. |
| Hordes (053) | Never occupy (unchanged). They fight the militia. |

## 9. Reports, events and radio

| Report type | Receivers | Content |
| --- | --- | --- |
| `occupation` | Owner, occupier | Start (attack battle linked), end (reason, duration, tribute hauled in total), policy changes. |
| `occupation_sabotage` | Occupier, owner | Losses of the last 6 h by unit, resistance trend. |
| Battle (`context: 'revolt'` / `'liberation'`) | Every side | As 024 reports, militia and hidden units shown. |

| WebSocket event | To | Payload |
| --- | --- | --- |
| `occupation:started` | Owner, occupier, their allies | Occupation summary. |
| `occupation:updated` | Owner, occupier | Resistance, coverage, tribute stock (throttled to the tick). |
| `occupation:ended` | Owner, occupier, their allies | Reason. |

Radio (057):
- **ALERTE** to the owner on start: « Rivebrune est occupée par Lysandre ».
- **ALERTE** to the occupier: resistance reaches 75, coverage drops below 1, revolt or liberation under way.
- **RAPPORT** to both: when a revolt ends.
- **INFO** to the occupier: when the tribute stock is full.

## 10. HTTP and API client

| Route | Purpose |
| --- | --- |
| `GET /occupation` | My occupations, as occupier and as owner. |
| `GET /occupation/:id` | Detail: place, sides, resistance and growth per hour, coverage, sabotage forecast, tribute stock and cap, policy, cooldown; the owner also sees the insurgent power. |
| `POST /occupation/:id/policy` | `{ policy }` (occupier). |
| `POST /occupation/:id/haul` | `{ troops, destination }` (occupier). |
| `POST /occupation/:id/withdraw` | `{ destination? }` (occupier). |
| `POST /occupation/:id/revolt` | `{ combat_strategy }` (owner). |
| `POST /occupation/:id/strategy` | `{ combat_strategy }` (occupier, garrison's strategy). |

Changes to existing routes:
- Movement create and estimate: `attack_mode`; `occupation_allowed` with its reason; a liberation target is recognised.
- City and outpost reads: `militia { current, full, full_at }`, `occupation` summary, `occupation_immune_until`.
- Spy reports: militia and hidden units.

Errors:
- `occupation:immune`;
- `occupation:not-occupier`;
- `occupation:not-owner`;
- `occupation:revolt-cooldown`;
- `occupation:units-confined`;
- `occupation:defenses-blocked`;
- `occupation:not-found`.

## 11. Web UI

| Place | What |
| --- | --- |
| Send wizard (045) | Order step for a city or permanent outpost target: « Piller » / « Occuper » with one line each, the répit reason, and « Libérer » shown as the order when the target is an occupied place of the sender's faction. The summary shows the target's militia when a spy report knows it. |
| City dashboard | « Milice » card: current / full, time to full. When occupied, a banner « Ville occupée par … depuis … », a resistance gauge with its growth per hour, garrison power next to insurgent power, hidden units, and « Se révolter » (`ConfirmButton`, cooldown shown). The recruitment panel shows the doubled cost; the defense panel is locked with the reason. |
| Occupations (occupier) | A section in the location switcher and an « Occupations » tab in the movements page. Each occupation shows the resistance gauge with trend, coverage, the sabotage forecast per hour, the tribute stock against its cap, the policy selector, and the actions « Renforcer », « Rapatrier le tribut » and « Lever l'occupation ». |
| Map (044) | An occupied place gets a ring and flag in the occupier's relation colour, and « Occupée par … » in the hover card and drawer. A place in répit gets a small shield marker. The legend gains both entries. |
| Reports | Occupation, sabotage and revolt details, using `CoordinatesLink` and `ResourceAmount` (067). |

## 12. Constants

| Constant | Value |
| --- | --- |
| `MILITIA_POINTS_PER_UNIT` | 50 building points |
| `MILITIA_MIN` | 10 |
| `MILITIA_OUTPOST` | 10 |
| Militia unit | attack 10, life 14 |
| `MILITIA_RECOVERY_MS` | 6 h, game time |
| `RESISTANCE_START` | 10 |
| Policies | 15 / 25 / 40 %, base +1 / +2 / +4 per hour |
| Shortfall factor / calm factor | 10 / 1.5 per hour |
| Sabotage | `max(0.5 %, resistance / 100 × 4 %)` per hour |
| `OCCUPATION_TICK_MS` | 10 min, game time |
| `REVOLT_COOLDOWN_MS` | 12 h |
| Revolt draw / loss | resistance −20 / −40 |
| `TRIBUTE_CAP_HOURS` | 24 |
| `OCCUPATION_IMMUNITY_MS` | 24 h |
| Recruitment during occupation | × 2 resources, combat units only |

All tunable with the admin combat simulator.

## 13. Persistence and migration

Migration `000NN_occupation`, the next free number at implementation (after 068's).

- **New table `occupation`**: id, location_kind, location_id, cell_id, owner_player_id, occupier_player_id, started_at, resistance, resistance_at, policy, combat_strategy, tribute_plastic / mushroom / plasma / water, sabotage_carry, revolt_cooldown_until, ended_at, end_reason. Partial unique index on open occupations per location; indexes by occupier and by owner.
- **`city` and `outpost`**: `militia_count`, `militia_updated_at`, `occupation_immune_until`.
- **`movement`**: `attack_mode`.
- **Reports**: `report_occupation` and `report_occupation_sabotage` tables, and a `context` on battle reports.
- **Counters**: `cities_captured` becomes `occupations` and keeps its values; new counter `liberations`.

**Existing data**:
- The live alpha has no taken settlement: its only capture (2026-12-03) was reversed by hand. No data conversion is needed.
- Militia starts full (`militia_count` = the full value at migration, written by a boot data step, since migrations never import app code, 054).

## 14. Objectives

- The achievement `city_taker` becomes « Occupant », measured by `occupations`, with thresholds 1 / 5 / 20.
- New achievement « Libérateur », measured by `liberations` (revolts and liberation attacks won as owner or helper), 1 / 5 / 20.
- 066's « Défense » dock entry loses its « captured city » trigger.

## Testing

| Area | Cases |
| --- | --- |
| Militia (core) | Full value from points with the floor, outposts flat; regrowth over 6 h; development growth raises the full value; presence keeps the defender in the fight; terrain and fortification apply, faction bonus does not; excluded from military value and battle record values. |
| Outcomes | Raid win loots, hauls and sends every survivor home; occupy win starts an occupation, keeps non-combat defender units and unarmed defenses, deletes nothing; « Occuper » refused during the répit at send, falls back to raid at arrival; camps and field stacks unchanged; the 2026-12-03 case (10 combat units against a 50-militia city) is a defender win. |
| Occupation | Garrison power, required power and coverage; reinforcement joins; departure of the last combat unit ends it; occupier's allies count; no movement slot. |
| Owner rules | Doubled cost for combat units only; hidden units invisible to the occupier but revealed by spying; confined units; defenses blocked and queue frozen; combat arrivals halt at the door as 068 posts; relic effects suspended; terraforming paused; territory unchanged. |
| Tribute | Share per policy at each tick, energy untouched; cap at 24 h; haul with garrison carriers only; convoy interceptable; return to stock on every end. |
| Resistance | Growth for each policy and coverage, clamped; sabotage rate with its floor and carry-over, carriers spared, largest stacks first; automatic revolt at 100. |
| Revolt | Insurgent side composition (militia × boost, hidden units); no terrain or fortification; win, draw and loss effects; cooldown; liberation attacks by the owner, an ally and a faction mate join the insurgents and ignore the cooldown; third-faction takeover and raid. |
| Répit | Set on every end but `replaced`; blocks occupation, allows raids. |
| AI | Alpha occupies only above 1.5 × requirement, reinforces, hauls, lifts; AI owner revolts above 1.2 ×; Harrow raids cities; hordes fight militia and never occupy. |
| Migration | Up / down; boot data step fills militia once; counter rename keeps values. |
| Web | Mode choice and reasons in the wizard; militia card; occupied banner and revolt confirm; occupations tab and actions; map ring, répit marker and legend; reports; a11y and consistency guards stay green. |

## Out of scope

- Taking a settlement by any means: annexation, ransom, vassal relationships.
- Population, morale or happiness systems beyond the resistance gauge.
- Tribute in energy, or tribute routes (061) from an occupied place.
- Occupying temporary camps.
- Changing 024's battle algorithm.

## Updates to other specs

| Spec | Change |
| --- | --- |
| [`024`](../024-player-combat-pvp/spec.md) | Outcomes matrix rows for cities and permanent outposts replaced by [§2.2](#22-outcomes-matrix-replaces-024s-rows-for-cities-and-permanent-outposts). Civilians no longer die with a lost place. A raid win sends every survivor home. |
| [`029`](../029-city-defenses/spec.md) | Defenses are no longer deleted on a lost battle. Unarmed survivors stay, inactive while occupied; the defense queue is frozen during an occupation. |
| [`028`](../028-command-center-shelter/spec.md) | Recruitment queues survive a lost battle; doubled cost for combat units in an occupied city. |
| [`033`](../033-alliances/spec.md) | Reinforcements may join an ally's occupation garrison. Reinforcement non-combat survivors go home after a lost place. |
| [`034`](../034-rankings/spec.md) | Militia excluded from military value; « destroyed with the capture » credit removed. |
| [`035`](../035-faction-exchange/spec.md) | Exchange orders are no longer cancelled by a lost battle. |
| [`048`](../048-battle-wreckage/spec.md) | Raid win: haul rides home. Occupy win: haul goes into the tribute stock. |
| [`050`](../050-relics/spec.md) | Theft roll at occupation start. Copies in an occupied place: effects and study suspended until liberation. |
| [`052`](../052-quests-and-achievements/spec.md) | `city_taker` becomes « Occupant »; « Libérateur » added. |
| [`053`](../053-world-events/spec.md) | Hordes fight the militia; wave sizing counts the militia's power. |
| [`054`](../054-player-profiles/spec.md) | `captured` becomes `occupied`; revolts and liberations are battles; sabotage losses count as units lost. |
| [`058`](../058-smarter-ai-players/spec.md) | Raid mode on cities; occupation, revolt and liberation policy ([§8](#8-ai-and-system-players-058)). |
| [`060`](../060-terraforming/spec.md) | A lost battle no longer cancels a project; an occupation pauses it. |
| [`061`](../061-resource-routes/spec.md) | Routes no longer change hands; no route may start at an occupied place. |
| [`064`](../064-fog-and-reconnaissance/spec.md) | Occupation garrison vision radius 1; the place's disc is mapped at the start. |
| [`065`](../065-territory/spec.md) | Territory never changes hands; « a capture keeps it » removed. |
| [`066`](../066-first-steps/spec.md) | « Défense » entry: the captured-city trigger is removed. |
| [`068`](../068-halt-and-interception/spec.md) | Combat units heading to an occupied own place halt at the door as a `halt` post; tribute convoys are ordinary convoys for interception and ambush; « Reprendre » toward a place that became occupied re-validates as a liberation. |

## Files (expected)

| Area | Files |
| --- | --- |
| Domain | `core/occupation/{constant,error,entity,service,resistance,tribute}.ts`, `core/city/militia.ts`, combat changes in `core/combat/{combat-service,troop-combat}.ts` (militia stack, presence) |
| Commands and jobs | `app/command/occupation/{start,tick,revolt,liberate,haul,withdraw,policy,end}.ts`, `apply-battle-outcomes.ts` (modes, no capture), `start-recruit.ts` (doubled cost), defense queue freeze, gathering (tribute), `adapter/job-queue/occupation/tick.ts` |
| Queries and web | `app/query/occupation/*`, `web/handler/occupation/*`, movement create and estimate, city and outpost reads, spy reports |
| Persistence | migration `000NN_occupation.ts`, `adapter/database/repository/occupation.ts`, types, boot data step for the militia |
| API client | `endpoints/occupation/*`, movement, city, outpost and report types, events |
| Web | `modules/occupation/*` (panel, gauge, actions, ws-listener), `movement/send/*` (mode), city dashboard militia card and banner, map layer and legend, report details |

## Numbers confirmed on review

The owner confirmed every number and rule below on 2026-12-03, except the occupation limit, which they removed (point 6).

1. Militia unit worth a basic combat unit (attack 10, life 14), floor **10** per city, flat **10** per permanent outpost, regrowing in **6 h**.
2. Tribute policies **15 / 25 / 40 %**, with resistance bases **+1 / +2 / +4** per hour, default « Normale ».
3. Resistance starts at **10**. The shortfall adds up to **+10/h**, and a garrison up to twice the requirement takes off up to **1.5/h**.
4. Sabotage **`max(0.5 %, resistance × 4 % / 100)`** of combat units per hour. Carriers are spared, so there is always some attrition.
5. A revolt multiplies the militia by **(1 + resistance / 100)**, with no terrain or fortification. A failed revolt: **−40**, a draw: **−20**, cooldown **12 h**.
6. **No occupation limit** (owner, review): players must reinforce their garrisons anyway. An occupation holds no movement slot.
7. Tribute stock capped at **24 h** of tribute. What is left returns to the place, up to its warehouses.
8. The owner's combat units recruited during an occupation are **confined** to the place, and the owner's armies arriving home **halt at the door** (068 post).
9. Relic effects and study are **suspended** in an occupied place; the theft roll happens at the start.
10. A third faction may take over an occupation (no répit) or break it with a raid (répit).
11. Default attack mode « **Piller** ».
12. The militia credits no military value and is not counted in the battle record.

## Implementation notes

### What was built

- **Domain**: `core/city/militia.ts` (full value from building points with the floor of 10, flat outposts, regrowth over 6 h, `MilitiaView`); the militia stack in `core/combat/combat-service.ts` (presence keeps the defender in the fight, terrain and fortification apply, no class, strategy, Arsenal or faction bonus); `core/occupation/` (constants of §12, errors of §10, entity, resistance growth and clamp, coverage, sabotage with floor, carry-over and largest stacks first, tribute share and cap, carrier loading, report metadata, the read view).
- **Commands and jobs** (`app/command/occupation/`): `start` (after an « Occuper » win: garrison in place, relic theft roll, vision disc, reports, events), `battle` (`afterSettlementBattle`: start, takeover by a third faction, raid that breaks an occupation, garrison destroyed), `tick` (the `occupation.tick` queue every 10 min: resistance, sabotage, sabotage reports every 6 h, automatic revolt at 100), `revolt`, `liberate`, `arrival` (occupier side joins the garrison, owner combat units halt at the door), `tribute` (share at each gathering tick, energy untouched; `collectTributes` for a whole pulse since 072), `actions` (policy, strategy, haul, withdraw, revolt), `end` (every end: tribute back to the place, répit except `replaced`, reports, events), `ensure-militia`. `apply-battle-outcomes.ts` resolves settlements in place by mode (no capture, no deletion; a raid sends every survivor home with loot and haul). `start-recruit.ts` doubles the cost of combat units; the defense build and queue are frozen; terraforming and relic study are extended by the occupation length.
- **Ports**: `OccupationPort` (`app/port/occupation.ts`) with `adapter/occupation/engine.ts` and a neutral binding for specs; `OccupationRepository` (`adapter/database/repository/occupation.ts`).
- **HTTP and API client**: the routes of §10 (`client.occupation.*`); `attack_mode` on movement create and reads; `attack_target` on the estimate (`settlement`, `occupation_allowed`, `occupation_refusal`, `occupied`, `liberation`); `militia`, `occupation`, `occupation_immune_until` on city and outpost reads; militia and hidden units in spy reports and target intel; `occupation` and `occupation_immune_until` on live map markers; `occupation` / `occupation_sabotage` report details; the `occupation` block and `militia` loss lines of battle reports; events `occupation:started`, `occupation:updated`, `occupation:ended`.
- **AI (§8)**: `core/player/system/goal/occupation.ts` (attack mode, occupier steps: withdraw, policy, haul, reinforce; owner steps: revolt, liberation, hidden recruitment), new step kinds in `execute.ts`, `full_militia` and spy militia in the AI state, `may_occupy` on the profiles (Alpha only).
- **Objectives**: « Occupant » (counter `occupations`) and « Libérateur ».
- **Web**: `modules/occupation/` (resistance gauge, « Milice » card, owner banner with « Se révolter », occupier card with the policy selector, « Renforcer », « Rapatrier le tribut » and « Lever l'occupation », hooks, ws listener with the radio lines of §9); « Piller » / « Occuper » / « Libérer » in the send wizard and the known militia in its summary; the « Occupations » tab of the movements page and section of the location switcher; the doubled cost note in recruitment and the locked defense panel; the map ring and pennant in the occupier's relation colour, the répit shield, « Occupée par … » / « En répit jusqu'à HH:MM » in the hover card and drawer, two legend entries; occupation and sabotage report details, revolt and liberation battle titles, militia and occupation lines in battle reports.

### Migration and boot step

- `00043_occupation`: on a scratch database migrated to `00042`, up 247 ms, down 223 ms, up again 248 ms. The `cities_captured` → `occupations` rename keeps its values. Down drops the new tables and columns, restores the battle context check and the counter name.
- `ensureMilitiaFull` (`data_backfill` key `militia`): first run wrote 3 settlements in 37 ms; the second run is a no-op (2 ms).

### Deviations

- **Haul and withdrawal** travel as base return trips (`createTripHome`), not as transport movements; they stay ordinary convoys for interception. The web haul sends every carrier of the occupier in the garrison (no per-unit picker).
- **Helpers of a liberation** fight without per-owner modifiers. A garrison winning against a third faction hauls nothing.
- **Sabotage reports** give the resistance trend from the start of the period.
- **Paused projects**: a city's terraforming project and relic study are extended by the occupation length rather than truly paused; the defense job is rescheduled on each tick while frozen.
- **Recruitment**: cancelling a recruitment started while occupied refunds the doubled cost.
- **Routes**: a route trip from an occupied origin is skipped with reason `carriers_away`.
- **Vision**: the occupier's end snapshot uses the settlement radius.
- **Hordes**: a horde beating a garrison ends the occupation as `garrison_destroyed`.
- **AI**: hauls when the stock holds 6 h of the cap (not on a 6 h timer), returns to « Normale » at resistance ≤ 60, revolts and liberates with the « Équilibrée » strategy, and reads the full militia through the port.
- **API**: the new city and outpost read fields are optional in the API types. The occupier's name in the owner's start radio is read with `GET /occupation/:id`. The occupation report does not link the start battle's report (it carries the battle id only).
- **Alliances**: reinforcements are not sent home automatically when their owner leaves the occupier's alliance (`onTroopsLeft` is not wired to alliance changes).
- **Map**: occupations and the répit are shown on live markers only (snapshots keep what was seen); inside a mist region the occupier's name is hidden like the owner's. The canvas draws the répit shield for as long as the last markers read says so; the hover card and drawer check the time.
- **Web**: the send wizard gives the répit reason without its end time (the estimate carries no `immune_until`); the location switcher lists the player's own occupations and opens the « Occupations » tab; the defense lock shows in the defense details panel.

## Nuages mobiles (slice 071)

The occupier's name is hidden on map markers while the drifting mist covers the place at the instant of the read. See [`071`](../071-drifting-weather/spec.md).

## Bulk tribute (slice 072)

Since [`072`](../072-performance-and-quality/spec.md) §4 the tribute is taken inside the bulk gathering pulse. `gatherSettlements` (`app/command/gather/pulse.ts`) reads the open occupations of the gathered places in one query (`OccupationPort.openAtPlaces`). `collectTributes` (`app/command/occupation/tribute.ts`) replaces the per-place `collectTribute`. It keeps the same share, cap and « tribute full » alert, and writes every changed tribute in one `occupation.saveTributes` query, on the tribute columns only.

The stock left in an occupied place is rounded to whole units before it is written. Before 072, a fractional share made the `integer` stock update fail, and that failure aborted the whole pulse transaction.

## Entretien des troupes (slice 077)

Occupation garrisons are En campagne, never helped by the occupied city's Réfectoire. Desertion can end an Occupation (`abandoned`) like Sabotage. An occupied city still pays its owner's Upkeep share. See [`077`](../077-troop-upkeep/spec.md).

## Trouées (slice 076)

A mist's effects are lifted inside its open Trouées (through `isMisted`). See [`076`](../076-favourable-weather-and-seeding/spec.md).
