# Slice 058 — Smarter AI players: goals, expansion, economy and war

**Status**: Planned.

## Summary

The system players of [`016`](../016-system-controlled-players/spec.md) (Alpha) and [`025`](../025-lawless-human-faction/spec.md) (Harrow) follow fixed priority lists. In the live game after the 055 world reset, both had **1 city, 20 outposts and only scouts** after a day of play:

| Observation (2026-11-29) | Alpha | Harrow |
| --- | --- | --- |
| Cities / outposts | 1 / 20 (cap) | 1 / 20 (cap) |
| Troops | 48 scouts | 67 scouts |
| Outposts with a gatherer | 0 | 0 |
| Cloning factory | level 2 | level 2 |
| Central inductor / water purifier | 0 / 0 | 0 / 0 |
| Outpost terrain | desert, ruins, scorched plain | desert, dunes, ruins |

The cause: the upgrade list keeps raising production and warehouses (levels 11–14) and never the cloning factory, so gatherers (factory 3), haulers (5) and founders (9) are never unlocked. Outposts are claimed with scouts and produce nothing; no city is ever founded; no army is ever built. Placement scores plastic + mushroom near the city, which on the 055 map lands on deserts and ruins.

This slice replaces the priority lists with a **goal planner**: each AI keeps a small set of goals, expands each into the chain of requirements it needs (founder ← cloning factory 9 ← …), and spends on what unlocks the current goal. On top of it:

- **Expansion**: outposts that fill what the empire lacks, on good terrain near routes, staffed with a gatherer and a hauler; poor or empty outposts are **abandoned**. New cities are planned, saved for, escorted and grown.
- **Economy**: producers and warehouses balanced by need; plasma and water; trade of surpluses.
- **War**: reactions to incoming attacks, defenses sized to real threats, revenge, spying before attacking, loot raids with carriers, fair target choice, wreckage pickup.
- **Pacing**: targets follow the **strongest human player**.
- **Two personalities**: Alpha is a **rival empire**; Harrow is a **raider** faction.
- **Admin view** of each AI's goals and reasoning.

The game is still in development: shipping this slice **resets the whole database** (players sign up again).

## Decisions (locked)

Outcome of an interview with the player (2026-11-29).

| Topic | Decision |
| --- | --- |
| Role | **Two personalities**: Alpha plays like a real rival empire (builds, expands, settles, trades); Harrow stays a raider faction (grows, then harasses players and joins the hordes of 053). |
| Brain | **Goal planner**: goals expanded backwards through requirements; spending follows the current goal. |
| Growth | **Paced on the strongest human player** (cities, army, buildings track the top human, a little behind early on). |
| Systems to learn | **Wreckage** pickup, **trade on the Bourse**, **defense reactions**. (Not sites and expeditions in this slice.) |
| Outposts | Placed to **fill what the empire lacks**, by **terrain and routes**; **bad ones abandoned**. |
| Cities | **Save up** for the next city, **escort the founder**, **grow the new city** with a short build order. |
| Economy | **Balanced by need** (incl. plasma and water), **staffed outposts** (gatherer + hauler), **trade surpluses on the Bourse**. |
| Bourse | System players **use the Bourse** like humans (player decision, 2026-11-29): more players will be added to the factions so the order books have counterparts. No AI-only exchange. |
| Defense | **React to attacks**, **defenses sized to threats**, **strike back** at attackers. |
| Attacks | **Spy first**, **raid for loot**, **fair targets**, **collect wreckage**. |
| Pacing reference | **The top human** by ranking score ([`034`](../034-rankings/spec.md)). |
| Debug | **Goals on the admin AI page** with the requirement chain and skip reasons. |
| Existing AI | **Reset the whole database** when this ships. |

## Vocabulary (to add to `CONTEXT.md` on implementation)

| Term | Meaning |
| --- | --- |
| **AI goal** | A target an AI empire works toward (« Fonder une 2e ville », « Équiper les avant-postes »…), with a priority and a status. |
| **Requirement chain** | The ordered steps that unlock a goal (buildings, technologies, troops, resources), computed from the requirement tables of [`014`](../014-requirements-pricing/spec.md). |
| **Pacing target** | The size an AI aims for, derived from the strongest human player. |
| **Deficit** | A resource the empire produces less of than its goals need. |
| **Abandon** (outpost) | Giving up an outpost: its troops go home, its stock is lost, the cell becomes free. |

## 1. Goal planner

### Model

Each tick (`tickSystemPlayers`, [`016`](../016-system-controlled-players/spec.md)), for each AI empire:

1. **Snapshot** (existing `collectSystemEmpireSnapshot`, extended with deficits, threats, pacing targets and outpost quality).
2. **Goals**: the goal generator ([§1 Goals](#goals)) returns the active goals with priorities from the snapshot, the profile and the pacing target.
3. **Chains**: each goal is expanded into its requirement chain: the missing buildings, technologies, troops and resources, in dependency order (`core/player/system/goal/chain.ts`, reading `core/requirement` and `core/pricing`).
4. **Plan**: the planner takes, for each queue (building per city, research, recruitment per city, defense per city, movements), the **first step** of the highest-priority goal that can use that queue now; leftover queue capacity goes to the next goals, then to upkeep (balanced economy).
5. **Budget**: when a goal is marked `saving` ([§3](#3-cities)), other goals may not spend the resources it needs below its reserve.
6. **Execute** through the existing commands and gates (`meets*Requirement`, movement budget, skippable errors), up to `SYSTEM_MAX_ACTIONS_PER_TICK` (25), replanning after each action as today.

The old fixed category ring (`base → settle → make-permanent → explore` / economy block) and its prepend rules are removed; existing helpers (scoring, transport, deploy, defenses, attack simulation) are reused as **step executors**.

### Goals

| Goal | Active when | Done when |
| --- | --- | --- |
| `core_economy` | Always | Every producer and warehouse needed for the current deficits is at the level the pacing target asks for. |
| `unlock_gatherers` | Any outpost lacks a gatherer and gatherers are not unlocked | Gatherer recruitable in a city. |
| `staff_outposts` | Any permanent outpost lacks its gatherer or hauler | Every kept outpost has its gatherer (best resource) and a hauler. |
| `expand_outposts` | Outposts < pacing target and the cap allows | Outpost count reaches the target. |
| `prune_outposts` | Any outpost scores below the abandon threshold ([§2](#abandon)) | No such outpost. |
| `found_city` | Cities < pacing target and city cap allows | New city founded. Priority grows with the gap to the target. |
| `grow_city` | A city younger than 72 h (scaled) or below its build order | Its build order is done ([§3](#grow-the-new-city)). |
| `plasma_and_water` | Central inductor or water purifier below the pacing target | Both at target. |
| `defend` | A threat is detected ([§5](#5-defense)) | Threat gone or handled. |
| `fortify` | Defenses below the level the recent threats ask for | At target. |
| `army` | Army power < pacing target | At target. |
| `raid` / `strike_back` | Army ready and a valid target exists ([§6](#6-attacks)) | Attack launched. |
| `collect_wreckage` | Known wreckage within reach | Collected. |
| `trade` | Surplus or shortage per [§4](#trade) | Trade done. |

Priorities are numbers from the profile ([§8](#8-personalities)); `defend` always comes first while a threat lasts.

### Example chain

`found_city` for Alpha with cloning factory 2: `architecture 2` (met) → `cloning_factory 3 … 9` (one upgrade at a time on the capital's building queue) → recruit `assembler` ×1 → escort ready ([§3](#escort)) → `base` to the chosen site → `settle`.

## 2. Outposts

### Placement (fill what it lacks)

Candidate cells: explored, passable, outpost-allowed terrain ([`055`](../055-world-generation/spec.md) §5), not adjacent to any settlement (rule of 016 kept), reachable by path.

`score = Σ_r need_r × coefficient_r` over plastic, mushroom, water, solar, where `need_r` is the empire's **deficit weight** for resource `r` (0.2 when comfortable, up to 3 when it blocks the current goal), then multiplied by:

| Factor | Value |
| --- | --- |
| Path cost home (055 path, in steps) | `1` up to 6 steps, falling to `0.3` at 25 steps |
| Road on the cell or a neighbour | × 1.2 |
| River on the cell (water) | counts in the water coefficient (055) |
| Defensive terrain (hills, forest, mountain) | × 1.1 |
| Known enemy settlement or army within 6 steps | × 0.4 |
| Terrain bad for the main deficit (e.g. desert when mushroom is short) | follows from the coefficients (055 §6) |

Claiming uses a `base` movement carrying **the gatherer for the cell's best needed resource** (and a hauler when available). Scouts are never used to claim.

### Staffing

Every permanent outpost keeps **one gatherer** of its best needed resource and **one hauler**. Full outposts (≥ 70 % of capacity, as today) are emptied by the existing transport loop; haulers come back and return. Missing staff is a `staff_outposts` step, recruited in the nearest city.

### Abandon

New command for every player: **abandon an outpost** (`POST /outpost/:id/abandon`). Troops on the outpost start a return movement to the nearest owned city; the outpost's stock is lost; the outpost row is deleted; the cell is free. Refused while a battle is in progress on the cell or troops are travelling to it (`outpost:abandon-blocked`). The web outpost dashboard gets « Abandonner l'avant-poste » with a confirmation.

The AI abandons an outpost when its score (current needs) is below **40 %** of the best open candidate and it is not the only source of a resource, or when it stayed **without gatherer for 48 h** (scaled) while gatherers were unlocked. At most one abandon per tick.

## 3. Cities

### Choosing the site

When `found_city` becomes active, the AI picks a site among explored, **livable** cells (055 §5) 8 to 20 path steps from its cities, scoring richness (`plastic + mushroom + water + solar × 1.25` with the deficit weights), a water source within 2 cells, road access and no enemy within 8 steps. The site is reserved in AI memory so outposts are not placed next to it.

### Save up for it

While `found_city` is the top goal and its chain needs resources (cloning factory levels, the founder, the escort), the goal is `saving`: other goals cannot spend below the reserve of those resources, except `defend` and `core_economy` steps that raise income.

### Escort

The founder travels with an escort of at least **30 %** of the empire's idle combat power (minimum 5 combat units) in the same `base` movement. After `settle`, the escort stays as the new city's garrison.

### Grow the new city

A new city follows a short build order before joining the general economy: recycling plant 5, mushroom farm 5, solar panel 4, both warehouses 3, cloning factory 3, then its share of the capital's research benefits. Resources for it may be sent from other cities with haulers (`transport` between own cities) when its stock blocks the order.

## 4. Economy

### Balanced by need

- **Deficits**: each tick computes, per resource, the hourly need of active goals (the next steps' costs spread over a 6 h horizon) against production. A resource below need is a deficit; its producer, warehouse and outpost weight rise.
- **Producers and warehouses** are raised by deficit, not by a fixed list; the cloning factory, research lab, command center, central inductor and water purifier come from goal chains.
- **Plasma and water**: the central inductor (once `architecture 5`) and the water purifier follow the pacing target like other buildings; plasma is spent on research and troops that need it.

### Trade

System players **trade on their faction's Bourse** ([`035`](../035-faction-exchange/spec.md), [`046`](../046-bourse-quick-trade/spec.md)) through the same commands as humans. The refusal for system players in `app/command/exchange/place.ts` is removed; escrow of resources and carriers, convoys, cancel and expiry apply unchanged. More players are expected in each faction (a later change), so the order books have counterparts; until then an AI order may simply stay open and expire.

- **Water first**: the water purifier ([§4](#balanced-by-need)) gives the AI its trading currency.
- **Sell surpluses**: a resource above 70 % of warehouse capacity that no active goal needs within 6 h is offered, a few lots at a time, at the best bid when there is one, otherwise at the last trade price (or a profile default), keeping enough carriers home for its own transports.
- **Buy shortages**: when a deficit blocks the current goal for more than 2 h and water is available, the AI buys the missing amount at up to **110 %** of the last trade price.
- **Limits**: at most **2 open orders per city** and no more than **30 %** of a resource's stock or of the water stock committed to orders at once; orders older than 12 h are cancelled and replaced.
- **Merchant caravans** ([`053`](../053-world-events/spec.md)): when a caravan is within reach and buys a surplus resource, the AI also sends it a caravan trade.

### Wreckage

When known wreckage (own battles, spy reports, explored cells; [`048`](../048-battle-wreckage/spec.md)) lies within 15 path steps and is worth at least one hauler trip, `collect_wreckage` sends haulers with a « Récupérer » movement.

## 5. Defense

### Threat detection

The AI reads its **incoming attacks** (same visibility as humans through Détection, [`030`](../030-intelligence/spec.md)) and spy reports, and keeps the last 7 days of attacks against it in memory (attacker, origin, strength).

### React to attacks

For each incoming attack, the AI simulates the battle with what it knows:

- **Would win**: stays; may add defenses if a batch fits before arrival.
- **Would lose but can be saved**: reinforces from another own city when troops arrive before the attack; otherwise sends the garrison away (a `base` movement to the nearest own outpost or city) to avoid losing it, and fills the shelter (028) with resources if it has one.
- **Cannot be saved**: evacuates troops and accepts the loss.

### Defenses sized to threats

The defense fill ratio (016: 50 % / 25 %) becomes a target from threats: the strongest attack seen in 7 days (or the strongest army within 15 steps, from intel) × 1.2, capped by capacity. Without threats the profile's base ratio applies.

### Strike back

Attackers of the last 7 days get a target bonus in [§6](#6-attacks); a successful attacker that captured an outpost or city becomes the top `strike_back` target once the army is ready.

## 6. Attacks

- **Spy first**: before attacking a target without a spy report younger than 6 h, the AI sends a spy (030) and waits for the report. The attack simulation uses the report (garrison, defenses, strategy) instead of guesses.
- **Raid for loot**: targets are scored by expected loot (stock from the spy report, minus what the shelter hides) and battle odds; raids carry enough carriers for the expected loot and return home. Conquest (capture) is attempted only by Alpha's profile when the target city would make a good site and Alpha is below its city target.
- **Fair targets**: targets with a ranking score below **50 %** of the AI's own, or players younger than 3 days, are excluded (except `strike_back`). Harrow's human-target bonus (025) applies only among fair targets.
- **Wreckage**: after a battle the AI won, haulers follow to collect the wreckage on the cell.
- The army readiness rules of 016 become the `army` goal with a pacing target instead of fixed counts.

## 7. Pacing on the top human

The **reference** is the human player with the highest ranking score (034); with no human, a fixed early-game reference applies (2 cities, 8 outposts, power of 40 combat units by day 7, scaled).

| Target | Formula |
| --- | --- |
| Cities | `max(1, top_human_cities)` for Alpha, `max(1, top_human_cities − 1)` for Harrow |
| Outposts | `min(cap, 3 + 4 × AI cities)` |
| Building level sum | `0.9 × top_human_building_levels` (Alpha), `0.7 ×` (Harrow) |
| Army power | `0.8 × top_human_army_power` during the first 3 days, then `1.0 ×` (Alpha) / `1.2 ×` (Harrow) |

Targets are recomputed once per hour. The AI never cheats past them: when it is ahead, its expansion goals go idle and it only keeps up economy and defense.

## 8. Personalities

| Trait | Alpha — rival empire | Harrow — raider |
| --- | --- | --- |
| Goal priorities | economy, cities, outposts, army | army, raids, outposts, economy |
| Cities | Follows the city target; may capture | One fewer than the top human; never captures |
| Attacks | Fair targets, conquest when useful | Frequent loot raids on fair targets, human bonus (025) |
| Hordes (053) | — | Its army joins the Nuit des cendres waves when the event runs |
| Defense base ratio | 50 % | 25 % |
| Trade | Bourse (sells surpluses, buys what blocks its goals) and caravans | Bourse, mostly selling raid loot for water |

## 9. Admin view ([`021`](../021-admin-operator-tools/spec.md))

The AI page (`/admin`) gains, per AI empire:

- **Goals**: list with priority, status (active, saving, blocked, done) and the next step.
- **Chain** of the top goals: each step with ✓ (met) or the missing level / resource.
- **Pacing**: reference human, targets and current values.
- **Last decisions**: the last 50 actions with the goal they served, and skipped attempts with their reason.
- **Memory**: reserved city site, threats, attackers, abandoned outposts.

## 10. Persistence

Migration `00032_ai_goals`:

- `system_player_memory.memory_json` gains `goals`, `reserved_city_site`, `threats`, `attackers` and `abandoned` (JSON, no new table).
- No change for humans except the outpost abandon command (no new column).

Deployment: **reset the database** with `yarn workspace @eoneom/server db:reset` (055) after asking the player; the next boot creates fresh AI empires on good city sites.

## Testing

| Area | Tests |
| --- | --- |
| Chains | Founder chain from cloning factory 2; gatherer chain; technology prerequisites; resources. |
| Planner | One step per queue per goal; `saving` reserve respected; `defend` first. |
| Outposts | Deficit weights move scores; path and road factors; claims carry a gatherer, never a scout; abandon rules. |
| Abandon command | Troops return, stock lost, cell free, blocked cases, web button. |
| Cities | Site scoring on livable terrain; escort size; garrison after settle; build order. |
| Economy | Deficits from goals; inductor and purifier; caravan trade; Bourse sell and buy decisions, price rules, order limits and renewal; system players no longer refused by `exchange/place`. |
| Defense | Win / save / evacuate decisions; reinforcement timing; threat-based defense ratio; attacker memory. |
| Attacks | Spy before attack; loot scoring and carriers; fair target filter; wreckage pickup. |
| Pacing | Targets from a top human; no human fallback; idle when ahead. |
| Simulation | A headless run over 7 game days (scaled) on a generated world: each AI founds ≥ 2 cities, every kept outpost has a gatherer, both build an army, Alpha's outposts are not all on desert, no tick error. |

## Out of scope

- Sites of interest, expeditions and relics for AI players.
- Guilds for AI players.
- New AI empires (still Alpha and Harrow); adding more players to the factions is a separate change.
- Diplomacy, alliances or chat for AI players.

## Evidence index (expected paths)

| Area | Path |
| --- | --- |
| Goals and chains | `apps/server/src/core/player/system/goal/*` |
| Planner | `apps/server/src/core/player/system/planner.ts` (rewritten) |
| Step executors | `apps/server/src/app/command/player/system/*` |
| Abandon | `apps/server/src/app/command/outpost/abandon.ts`, web outpost dashboard |
| Admin | `apps/web/src/modules/admin/system-player-observability/*` |
| Migration | `apps/server/src/adapter/database/migrations/00032_ai_goals.ts` |

## Assumptions (confirm on review)

1. **Outpost abandon is a command for every player**, with a web button, since the AI needs it and the rule is general.
2. **Bourse rules**: sell above 70 % of warehouse when no goal needs it; buy at up to 110 % of the last price when a deficit blocks a goal for 2 h; at most 2 open orders per city and 30 % of a stock committed; orders renewed after 12 h.
3. City sites **8–20 path steps** from existing cities; escort **30 %** of idle combat power (min 5 units).
4. New-city build order: recycling plant 5, mushroom farm 5, solar 4, warehouses 3, cloning factory 3.
5. Fair targets: ranking score ≥ **50 %** of the AI's, player older than **3 days**.
6. Pacing formulas of [§7](#7-pacing-on-the-top-human), recomputed hourly; fixed reference without humans.
7. Abandon threshold: below **40 %** of the best candidate, or **48 h** without gatherer.
8. Harrow joins Nuit des cendres waves with its own army during the event.
9. The 016 fixed category ring and prepends are removed; existing scoring and executors are reused.
10. Shipping resets the whole database (player decision); migration number **00032** follows 056's 00031.
