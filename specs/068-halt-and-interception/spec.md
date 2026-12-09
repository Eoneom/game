# Slice 068 — Halte, redirection et interception

**Status**: Implemented on `main` (slice 068): migration `00042_movement_control` (leg anchor and interception target on `movement`, `battle.context` / `battle.post_id` with the partial unique index, `report_interception`, `report_territory_post`) and the boot step `ensureFieldPosts`; `MovementTimeline`; « Halte », « Modifier », « Intercepter », « Embuscade », « Reprendre »; field encounters (`field.encounter` jobs) with delays, loot and wreckage; stationing alerts; `controls` / `current` / `paused_until` on reads; the AI policy of §12.1; achievement `ambusher`; and the web panels, wizard modes and map markers of §15. See [Implementation notes](#implementation-notes).

**Index**: Halte, redirection et interception: stopping, redirecting and meeting movements in the field

## Summary

Today a movement cannot be touched once it has left: no rule stops it, turns it or meets it on the way. Battles only happen at a destination ([`024`](../024-player-combat-pvp/spec.md): « auto-defend only… no manual intercept from other cells »), and the movements page says « No cancel (not a game rule) » ([`045`](../045-movements-revamp/spec.md)). A convoy is safe until it arrives, an army can only be met at its target, and 061's « Convoi perdu » has no battle that could cause it.

This slice gives players control of their troops in the field, and a way to fight them there:

1. **« Halte »**: the player stops one of their own movements. The troops stop on the cell where they are and become a **field post** (« poste ») there, keeping their cargo. From it they can **« Reprendre »** (resume the original order), **« Rentrer »**, or take any new order from that cell.
2. **« Modifier »** (redirection): the player gives one of their own movements a new destination and/or a new order without stopping it first. The movement keeps its row and its id. A new leg starts from the troops' current cell after a short regrouping time.
3. **« Intercepter »**: the player sends troops against a **visible hostile movement**. The server computes the **meeting cell**: the first cell on the target's path that the interceptor reaches before the target does. The interceptor waits there and a battle breaks out when the target enters the cell.
4. **« Embuscade »**: a post set in ambush attacks **every hostile movement that enters its cell**.
5. **Field battles**: the target's survivors carry on toward their destination, delayed. A target that is wiped out ends there: its cargo is looted, and what the winner cannot carry becomes wreckage.

Every time-dependent rule uses one timeline helper for movements (`MovementTimeline`, [§2](#2-movement-timeline)): the cell a movement is on at a given time, and when it enters each cell, from the cumulative step costs of its path. 064 and 065 already rely on these step-cost timings.

**Depends on**: [`010`](../010-troop-movement-combat/spec.md) (movements, return trips), [`012`](../012-communication-reports/spec.md) (reports), [`017`](../017-realtime-websocket/spec.md) (events), [`018`](../018-app-composition-jobs/spec.md) (jobs), [`024`](../024-player-combat-pvp/spec.md) (battles, loot, field stacks), [`027`](../027-military-economy-technologies/spec.md) (speed and combat modifiers), [`028`](../028-command-center-shelter/spec.md) (movement cap), [`030`](../030-intelligence/spec.md) (Détection, incoming attacks), [`034`](../034-rankings/spec.md) (military value), [`035`](../035-faction-exchange/spec.md) (convoys), [`044`](../044-world-map-revamp/spec.md) / [`057`](../057-game-shell/spec.md) (map, radio), [`045`](../045-movements-revamp/spec.md) (movements page, send wizard), [`048`](../048-battle-wreckage/spec.md) (wreckage), [`049`](../049-exploration-sites-events/spec.md) (expeditions), [`050`](../050-relics/spec.md) (concealment, speed), [`053`](../053-world-events/spec.md) (mist, storms, hordes, caravans), [`054`](../054-player-profiles/spec.md) (battle record), [`055`](../055-world-generation/spec.md) (paths, step costs, terrain in battle), [`056`](../056-guilds/spec.md) (guild jobs, Ombres), [`061`](../061-resource-routes/spec.md) (route trips), [`067`](../067-ui-consistency/spec.md) (confirmation button, coordinate links). **Must land after [`064`](../064-fog-and-reconnaissance/spec.md) and [`065`](../065-territory/spec.md)**, which it extends: field stacks and the `reconnaissance` row, `GET /world/sightings`, `movement.arrive_at`, `RoutePort.cumulativeCosts` and the jobs that fire when a movement enters a cell.

## Decisions (locked)

Owner decisions (2026-12-03): the original request (« owner ») and the review of this spec (« owner, review »). Rows marked « spec » are choices this spec makes where the owner left things open. Every judgment call has been answered; none remains open.

| Topic | Decision |
| --- | --- |
| Halte scope (owner) | Any **own** movement, outgoing or return, may be stopped, except **exchange convoys** and their carriers' return trip (`exchange_trade_id`) and an **attack already in battle** (`battle_id`). |
| Per-action table (owner, review) | Halte and « Modifier » follow the table of [§3.1](#31-which-movements-may-be-stopped-or-redirected): also refused for expeditions waiting at their site, `terraform` convoys and guild deliveries. A halted or redirected route trip leaves its route, which pauses (« Convoi détourné »). |
| Where they stop (owner) | On **the cell where they are** at that moment (`MovementTimeline.positionAt`). They become a **field stack** (troops with `movement_id` null), like 024 attack survivors and 064 reconnaissances. The finish job is cancelled. |
| Cargo (owner) | **Kept** by the stopped troops; it rides on when they move on. Beaten on the cell, they lose it to the winner, and the rest becomes wreckage (048). |
| From a halt (owner) | « Reprendre » (original destination and order, re-validated, cap applies), « Rentrer » (nearest own city, or a chosen own place), or **any new order** from the cell. |
| Redirection (owner) | « Modifier » changes the destination and/or the order of an own movement under way. Same scope as Halte. The movement keeps its row and id. Full validation as at creation. |
| Redirection cost (owner, review) | **No maximum** number of redirections. Each costs a **regrouping time** of 30 s of game time (`REDIRECT_REGROUP_MS`, scaled), during which the troops stand on their cell, plus the part of the step already walked. |
| Interception (owner) | **Both modes**: « Intercepter » a visible hostile movement (server computes the meeting cell), and « Embuscade » on a cell. |
| Survivors (owner) | The intercepted movement's survivors **continue** with their original order, **delayed**. Wiped out → the movement ends, its cargo is looted, the rest becomes wreckage. Interceptor and ambusher survivors stay on the cell. |
| Battle delay (owner, review) | 024 battles resolve in one burst (`COMBAT_ROUND_INTERVAL_MS` = 0), so a field battle takes no time. The surviving target is delayed by a fixed **5 min of game time** (`FIELD_BATTLE_DELAY_MS`, scaled): an interception buys time for whoever is threatened. |
| Field post model (owner, review) | **One table for every field stack a human keeps on purpose**: 064's `reconnaissance` row is generalized into **`field_post`** (`kind`: `reconnaissance` / `halt`; `stance`: `hold` / `ambush` / `intercept`; cargo; resume order; expiry). One row per player and cell. See [§4](#4-field-posts). |
| Reconnaissance actions (owner, review) | 064's restriction (`reconnaissance:use-actions`: only « Avancer vers… » and « Rentrer ») is **lifted**: every post, reconnaissance included, accepts any order from its cell. |
| Existing field stacks (owner, review) | 024 occupation survivors left on a field cell, and every existing human field stack at migration, become **halt posts** (slot counted without check, 24 h limit). There is no free permanent parking any more. |
| Free cell (spec) | A post may only stand on a cell with **no settlement and no stationary troops of another player**, so it stays a single-owner field stack that 024 can attack. A halt on a cell that is not free falls back along the cells already crossed ([§3.2](#32-where-the-troops-stop)). Territory plays no part in this rule. |
| Posts on foreign territory (owner, review) | Troops may halt, and posts of **any stance** may stand, inside another player's territory (065). The territory owner is **always informed**, whatever their Détection: a **stationing alert** (report, WebSocket event, radio line with « Voir sur la carte »), grouped like 065's passage alerts. On the owner's territory the post is visible to the owner and their allies **whatever its stance** (the ambush hiding below Détection 3 does not apply there), and they can attack it as a field stack (024). See [§4.4](#44-posts-on-foreign-territory). |
| Movement cap (spec) | **A post holds one slot**, as 064's reconnaissance does. A halt turns the movement's slot into the post's. A redirection keeps the movement's slot. |
| Time limit (spec) | **24 h**, not scaled, the same constant as 064 (`FIELD_POST_MAX_STAY_MS`). Reset by « Prolonger ». On expiry the troops go home with their cargo. Ambushes and interception posts have the same limit. |
| Exact position (spec) | Halts and redirections both use the **last cell entered**, never a point between two cells. Paths, territory, posts and battles are cell-based, and the part of a step already walked is lost: a small, fair cost that also discourages spam. |
| New actions (owner, review) | `MovementAction.INTERCEPT` with `movement.target_movement_id`, and `MovementAction.AMBUSH` (« Embuscade », to a cell). Both need an army that may attack (024 composition: ≥ 1 combat unit, no scout) and a `combat_strategy`. **No technology** is required: interception and ambushes are the counterplay to raids, so they are not locked behind research. |
| Hostile (spec) | Another faction, and therefore never an ally (033 alliances are single-faction). Same-faction movements are refused (`combat:same-faction-attack`) and never trigger an ambush. |
| Visible target (spec) | Interception needs the target to be visible to the sender at order time: a 064 sighting in their or their allies' vision, a 065 passage on their land, or an incoming attack shown with its path (030 Détection ≥ 2). Concealed (050), misted (053) and Ombre-only (056, viewer below Détection 5) movements are not visible and cannot be targeted. |
| Meeting cell (owner, review) | The **earliest** cell on the target's remaining path, origin and destination excluded, that the interceptor reaches **strictly before** the target enters it, within 60 plain steps of path cost and 24 h. One bounded Dijkstra per origin (cached), never one A* per cell ([§6.2](#62-meeting-cell)). |
| Ambush rules (owner, review) | An ambush attacks every hostile movement that **crosses** its cell (origin and destination excluded): every action, return trips and route trips included, **concealed and misted movements too** (an ambush strikes what walks into it, it does not need to see it in advance). Exceptions: exchange convoys, hordes (053), and Ombre-only movements unless the ambusher's Détection is ≥ **5**. An ambush post is **hidden from 064 sightings** for viewers whose effective Détection is below **3**, except on the viewer's own (or an ally's) territory. It stays attackable and spyable by anyone who targets its cell. |
| Defender strategy (spec) | The movement's `combat_strategy` when it has one (attacks), else `balanced`. Attacker strategy: the post's strategy, chosen with the order (default `balanced`). |
| Terrain (owner, review) | In a field encounter the **post side** (interceptor or ambusher) gets the terrain multiplier of 055 §7, not the movement: it chose and holds the ground. |
| Cargo loot (owner, review) | Carried goods are **not a stock**: the winner's carriers take **100 %** of them up to their capacity, in 024's order (plastic → mushroom → plasma → water), with no ratio and no shelter. 048 then hauls wreckage with the capacity left. Plastic, mushroom and plasma that stay become wreckage on the cell. Water that stays is lost (048: spilled water is lost). The same rule applies when a 024 attack beats a post that holds cargo. |
| Warning (owner, review) | An interception warns the target's owner through « Entrants » under the **030 Détection rules**, timed at the meeting. An **ambush warns nobody**, apart from the stationing alert of a post on foreign territory. |
| System players (owner, review) | Humans may intercept and ambush ordinary system-player movements (016, 025, 058), which are another faction. **The AI uses the mechanics too**, through a small bounded policy in the 058 goal model: defensive interception of incoming attacks, at most one ambush on a recent attacker's approach route, and a redirection home of an attack that has become a losing one or of an army needed for defense ([§12](#12-objectives-ai-and-system-players)). AI empires already fight each other (058 fair targets include system players), so AI may intercept and ambush other AIs. **Hordes** (053) are never intercepted nor ambushed, and never intercept. |
| Guild delivery wiped out (owner, review) | The job fails and the deliverer **receives the usual strike** (« avertissement », 056 §5), with the normal job-failure report and radio line. |
| Ombre-only posts (owner, review) | An Ombre-only post stays hidden from players below Détection 5, and raises no stationing alert for them, even on their own territory (consistent with 064 and 056). |

## Vocabulary (to add to `CONTEXT.md` on implementation)

| Term | Meaning |
| --- | --- |
| **Halte** | Stopping an own movement where it is. The troops become a post on that cell. |
| **Redirection** (« Modifier ») | A new destination and/or order for an own movement under way. A new leg starts from its current cell. |
| **Leg** (*tronçon*) | The part of a movement's journey timed from one anchor: its departure, a redirection or the end of a field battle. |
| **Regrouping** (*regroupement*) | The pause before a redirected movement sets off again. |
| **Field post** (*poste*) | A player's troops kept on a field cell on purpose: a reconnaissance (064) or a halt. One per player and cell. It holds one movement slot and lasts 24 h unless extended. |
| **Stance** (*posture*) | What a post does: `hold` (« En halte »), `ambush` (« En embuscade »), `intercept` (« En interception »: waiting for one target). |
| **Resume order** (*ordre suspendu*) | The destination and order a halted movement had, kept on the post for « Reprendre ». |
| **Interception** | Troops sent to wait on a cell of a visible hostile movement's path and fight it there. |
| **Meeting cell** (*case de rencontre*) | The cell an interception waits on, computed by the server. |
| **Embuscade** | A post that attacks every hostile movement crossing its cell. |
| **Encounter** (*accrochage*) | A field battle between a post and a movement entering its cell. |
| **Stationing alert** (*alerte de stationnement*) | The report, WebSocket event and radio line a territory owner gets when another player's post appears on their land, whatever their Détection. |

*Avoid*: « annuler » for a halt (troops do not go back in time), « patrouille » (not a feature), « intercepteur » for the interceptor (it is a combat unit name, 024).

## 1. Overview of the mechanics

| Mechanic | Who | Trigger | Result |
| --- | --- | --- | --- |
| Halte | Movement owner | `POST /troop/movement/:id/halt` | Movement deleted; troops and cargo become a `halt` post (or join an own garrison or post) on the current cell. |
| Redirection | Movement owner | `POST /troop/movement/:id/redirect` | Same row; new path from the current cell; regrouping; new `arrive_at`; jobs rescheduled. |
| Reprendre / Rentrer / new order | Post owner | `/troop/post/:id/…`, `POST /troop/movement` from the post cell | A new movement from the post cell. |
| Intercepter | Any player | `POST /troop/movement` `action: intercept` | Movement to the meeting cell → `intercept` post → encounter when the target enters. |
| Embuscade | Any player | `POST /troop/movement` `action: ambush`, or `/troop/post/:id/ambush` | `ambush` post → an encounter with each hostile movement crossing the cell. |

## 2. Movement timeline

### 2.1 Timing model

A movement is timed today by `started_at` and its finish job (`arrive_at`, stored since 064). 064 sightings and 065 passages spread that duration along the path in proportion to the step costs (065 §4). Halts, redirections and delays need a **leg anchor** so that a pause or a new path does not rewrite the past:

| Column (new) | Meaning |
| --- | --- |
| `movement.leg_started_at` (timestamptz, null → `started_at`) | When the current leg sets off: departure, end of regrouping, or end of a field battle delay. |
| `movement.leg_start_cost` (double precision, default 0) | Cumulative path cost at which the current leg starts: 0 for a new path, `C_k` after a battle on cell `k`. |

`MovementTimeline` (`core/troop/movement/timeline.ts`, pure) takes the decoded path, its cumulative costs `C_0 = 0 … C_n` (065's `RoutePort.cumulativeCosts(cells)`), `leg_started_at`, `leg_start_cost` and `arrive_at`:

- `costAt(t)`: `leg_start_cost` while `t ≤ leg_started_at` (the troops wait on the anchor cell). Otherwise `leg_start_cost + (C_n − leg_start_cost) × (t − leg_started_at) / (arrive_at − leg_started_at)`, clamped to `C_n`.
- `entryAt(i)` for cells after the anchor: the inverse, `leg_started_at + (arrive_at − leg_started_at) × (C_i − leg_start_cost) / (C_n − leg_start_cost)`.
- `positionAt(t) → { index, cell, entered_at, next_entry_at }`: the **last cell entered**, the largest `i` with `C_i ≤ costAt(t)`.
- `remaining(t)`: the cells after `positionAt(t).index` with their entry times.

The helper only answers for the present and the future. Times before the latest anchor are not kept (no surface needs them: sightings send `exit_at ≥ now`, passages and encounters are future jobs). **064's `visibleStretches` and 065's entry time and current cell call this helper** instead of timing `started_at → arrive_at` themselves (see [Updates to other specs](#updates-to-other-specs)).

### 2.2 How each event moves the anchor

| Event | `path` | `leg_started_at` | `leg_start_cost` | `arrive_at` |
| --- | --- | --- | --- | --- |
| Creation | Planned path | `started_at` | 0 | `started_at + duration` |
| Redirection at `now` | New path from the current cell | `now + REDIRECT_REGROUP_MS` | 0 | `leg_started_at + duration(new path)` |
| Field battle on cell `k`, ended at `t_end`, survivors continue | Unchanged | `t_end + FIELD_BATTLE_DELAY_MS` | `C_k` | `leg_started_at + (arrive_at_old − entryAt_old(k))` (the remaining duration is kept) |

The finish job is cancelled and scheduled again at the new `arrive_at` (`cancelTroopMovementFinish`, then `scheduleTroopMovementFinish` with the same singleton key `movement_id`; pg-boss singletons only block `created` / `retry` / `active` jobs, so the new one is accepted). The 065 `territory.passage` and 068 `field.encounter` jobs do **not** need explicit rescheduling: at run time they recompute the entry time from the timeline and reschedule themselves when it lies in the future, or do nothing when the cell is no longer on the remaining path (065 §4 step 3).

### 2.3 API and web

`GET /troop/movement` and `/troop/movement/:id` add `leg_departure_at` (ms), `leg_start_index` (the path index of the anchor cell; 0 for a new path), `paused_until` (ms or null while regrouping or delayed) and, on the detail, `current: { coordinates, index }`. `path` is always the current leg's path, from its anchor to the destination. The map token (`modules/map/movements.ts`) moves along `path` from `leg_start_index` between `leg_departure_at` and `arrive_at`, and stays on the anchor cell until `leg_departure_at`.

## 3. Halte

### 3.1 Which movements may be stopped or redirected

The same table decides « Halte » and « Modifier ». A refused movement gets `movement:control-not-allowed` with a reason (`exchange`, `in_battle`, `expedition_waiting`, `terraform`, `guild_delivery`, `not_owner`, `system`).

| Movement | Halte | Modifier | Notes |
| --- | --- | --- | --- |
| `explore` (plain, 064 hop) | Yes | Yes | Halted: it maps the path crossed so far plus the scout disc around the halt cell, as an arrival there would (064 §4). No trouvaille and no site event. The post is a `reconnaissance` when 064's `canStay` holds (scout-only, no cargo), else a `halt`. |
| `explore` as an expedition, on its way (`site_id`, no `site_event_id`) | Yes | Yes | The expedition is dropped and the visit is not used. « Reprendre » re-validates the site (`site:already-visited`, site gone → plain explore). |
| Expedition waiting at its site (`site_event_id`) | **No** (`expedition_waiting`) | **No** | The troops are already on the site and the pending choice is their order (049, 6 h timeout). |
| `base`: stationing, camp, rebase | Yes | Yes | Redirecting to a camp re-checks terrain, public sites and the 065 ban. |
| Return trips (`is_return`: explore, transport, spy, collect, caravan, reinforce turned back, recall, automatic reinforcement return, the carriers' return after a field win, an abandoned outpost's garrison) | Yes | Yes | Cargo kept. A redirection clears `is_return` unless the new order is « Rentrer » (a `base` to an own city or outpost). |
| `transport` | Yes | Yes | Cargo kept. |
| Route trip and its carriers' return (061, `route_id`) | Yes | Yes | The movement leaves its route: `route_id` cleared, its carriers removed from the route's assignment, and on an outbound trip the route **pauses** with the new reason `convoy_diverted` (« Convoi détourné »). A route left with no carrier pauses with « Plus de transporteurs ». `on_trip` is cleared, so the 061 check never reads a halt as « Convoi perdu ». |
| `attack` on its way | Yes | Yes | The defender's « Entrants » entry disappears (`movement:incoming-withdrawn`, [§9](#9-websocket-events)). |
| `attack` in battle (`battle_id`) | **No** (`in_battle`) | **No** | Owner decision. |
| Movement in a field encounter (a battle with `context` ≠ `attack` and this `movement_id`, a second at most) | **No** (`in_battle`) | **No** | Same rule. |
| `spy` | Yes | Yes | Spies are never announced, so nobody else is told. |
| `reinforce`, `support` | Yes | Yes | A redirection re-validates the host (`alliance:invalid-reinforce-target`, 056 support target). |
| `collect` | Yes | Yes | |
| `caravan` | Yes | Yes | « Reprendre » and a redirection re-check the caravan (`world-event:caravan-not-here`). |
| `terraform` (060) | **No** (`terraform`) | **No** | It belongs to an improvement order: cancelling the work (060) is the way to stop it. |
| Guild delivery: a movement named by a job's `waiting_for` with stage `delivery` (056 « Transport », « Rapatriement », « Récupération » once loaded) | **No** (`guild_delivery`) | **No** | Its cargo is the requester's escrow. A halt would strand someone else's goods. |
| Other movements that complete a guild job on arrival (Raid commandé, Espionnage commandé, Renfort à gages, Chantier assisté, Repérage, Expédition commandée, a pickup before loading) | Yes | Yes | The job keeps waiting until its deadline (056 §5). « Reprendre » can still complete it. The confirmation says « Le contrat de guilde attend l'arrivée de ces troupes. ». |
| `intercept` on its way | Yes | Yes | The interception is dropped (`target_movement_id` cleared on halt). A redirection to another order drops it too. |
| `ambush` on its way | Yes | Yes | |
| `exchange` convoys and their carriers' return (`exchange_trade_id`) | **No** (`exchange`) | **No** | Owner decision. Convoys do not count toward the cap (035), so controlling them would also give free slots. The 045 copy « il ne peut être ni modifié ni intercepté » stays true. |
| Horde waves (053) | **No** (`system`) | **No** | Driven by their world event. |
| System-player movements | Only by their own AI (§12) | Only by their own AI | Same commands and rules as for humans. |
| 064 reconnaissance | n/a | n/a | Already a post. |

### 3.2 Where the troops stop

At `now`, `MovementTimeline.positionAt(now)` gives the last cell entered (during regrouping or a battle delay, the anchor cell). Then:

1. **Own city or outpost** on that cell → the troops join its garrison (`TroopService.mergeTroopsInCell`). Cargo goes into the stock as a `base` arrival does: cities take everything, plasma and water included (010); an outpost takes plastic, mushroom and plasma up to its warehouses. What the stock cannot take has nowhere to go, since a post cannot stand on a settlement cell: overflow becomes wreckage on the cell, and water is lost (048: spilled water is lost). The confirmation warns « L'eau transportée sera perdue » or « Une partie de la cargaison sera perdue » in those cases.
2. **Own post** on that cell → the troops merge into it: cargo added; `kind` stays `reconnaissance` only if both were reconnaissances; the resume order is kept if both orders are the same (action + destination), otherwise cleared (« Reprendre » unavailable); `expires_at` reset to `now + FIELD_POST_MAX_STAY_MS`.
3. **Free cell** (no settlement, no stationary troops of another player) → a new `halt` post (`stance: hold`).
4. **Not free** (another player's city, outpost, camp or stack: paths go through any settlement, since 055 costs only depend on terrain) → walk back along the cells already crossed on the current leg to the latest one where 1–3 applies. Reaching the leg's first cell:
   - a field cell → rule 3 there (or 2);
   - the origin settlement → rule 1 (a halt right after departure is a free cancel, which is fair: the troops have not gone anywhere);
   - an allied city the troops were recalled from (033 `base` recall) → they are stationed there again, as before the recall.

   The step back is at most a few cells, and the troops already crossed them.

A halt never moves troops forward and never fails for lack of a cell. Territory (065) plays no part in where the troops stop: a halt inside another player's territory is allowed like anywhere else, and raises a stationing alert for the territory owner ([§4.4](#44-posts-on-foreign-territory)).

### 3.3 Effects

In one transaction (`haltTroopMovement`, `app/command/troop/movement/control.ts`):

- The troops' `movement_id` is set to null and they are merged per §3.2. The movement row is deleted. Its cargo moves to the post (or the stock), its resume order is written to the post (`resume_json`, [§4.1](#41-storage)), and its slot becomes the post's (no cap check).
- After commit: `cancelTroopMovementFinish`. A finish job that runs anyway finds no row and is swallowed (`troop:movement:not-found`, 010). Passage and encounter jobs find no movement and do nothing.
- Attack: `movement:incoming-withdrawn` to the defender (effective Détection ≥ 1, not concealed, not misted).
- Interceptions aimed at this movement fail at once: « Cible perdue » ([§6.5](#65-failure)).
- Route and guild hooks per §3.1. Explore reveal per §3.1.
- No report for the owner (it is their own action). Radio INFO « Troupes arrêtées en (x, y) ». `field-post:updated` (`halted`) and `troop:movement-updated` (`removed`).
- On a cell claimed by another player: a stationing alert for the territory owner ([§4.4](#44-posts-on-foreign-territory)).

## 4. Field posts

### 4.1 Storage

064's `reconnaissance` row becomes **`field_post`**. 064 and 068 need the same thing: a player's stationary troops on a field cell, with a slot, an expiry and actions. Two tables would duplicate the cap count, the expiry job, the « Rentrer » path, the merge rules and the map markers. Each new kind of field stack would also have to know about every earlier one. One table with a `kind` keeps 064 unchanged in behaviour.

| Column | Notes |
| --- | --- |
| `id`, `player_id`, `cell_id`, `x`, `y` | Unique (`player_id`, `cell_id`), as 064. The troops are the player's stationary troops on that cell. |
| `kind` | `reconnaissance` (made by an explore arrival, 064) or `halt` (everything else). Labels and the 064 Guide step read it. |
| `stance` | `hold` (default), `ambush`, `intercept`. |
| `combat_strategy` | For `ambush` and `intercept`; null otherwise. |
| `intercept_movement_id`, `intercept_meet_at` | The target and the expected entry time, for `intercept`. No foreign key (the target may vanish). |
| `plastic`, `mushroom`, `plasma`, `water` | Cargo held by the post's carriers (numeric, default 0). |
| `resume_json` | `{ action, destination, combat_strategy, site_id, site_stance, origin }` of a halted movement, or null. `origin` keeps the movement's original origin for reports and 024 retreats. |
| `arrived_at`, `expires_at` | 24 h stay, as 064. |

**Migration path**: if 064 has shipped, this slice renames `reconnaissance` to `field_post` and adds the columns, with `kind = 'reconnaissance'` for existing rows. If both slices are implemented together, 064 creates `field_post` directly with these columns. **Done**: 064 shipped with `field_post` in this shape (only `reconnaissance` / `hold` rows), `FieldPostService` in `core/troop/post/`, `field-post.expire`, `field-post:updated`, `/troop/post/*` and the `post:*` errors (`FieldPostError`), so no rename is needed. `ReconnaissanceService` becomes `FieldPostService` (`core/troop/post/`), and `reconnaissance.expire` becomes `field-post.expire`.

### 4.2 Rules

| Rule | Decision |
| --- | --- |
| Cell | A free cell (§3.2). Posts never stand on a settlement cell. |
| Slot | One per post (`AppService.getMovementCapacity` = movements + posts; 064 already counts reconnaissances). « dont N sur le terrain » on the meter. |
| Expiry | `expires_at = arrived_at + FIELD_POST_MAX_STAY_MS` (24 h, not scaled). « Prolonger » or any arrival that merges resets it to `now + 24 h`. On expiry: « Rentrer » to the nearest own city with the cargo; radio INFO « Vos troupes en (x, y) rentrent ». An interception post that expires before its target comes also fails (« Cible jamais venue »). |
| Vision | A post with at least one scout-role unit sees at `RECONNAISSANCE_VISION_RADIUS` (1, 064). Otherwise it only sees its own cell (radius 0). An army does not watch a region, but it knows what stands with it. |
| Visibility to others | A field stack in 064 sightings (`stacks`, with `reconnaissance` replaced by `stance: 'hold' \| 'intercept'`), except an `ambush` post, which is hidden from viewers below effective Détection 3 and shown with `stance: 'ambush'` from 3. On a cell claimed by the viewer or a current ally, the post is shown whatever its stance (§4.4). Ombre-only posts are hidden below Détection 5 everywhere, own territory included (064, owner review). |
| Attackable | A single-owner field stack, so `resolveAttackTarget` (024) and `resolveSpyTarget` (030) already accept it, and `listIncomingAttacks` warns the owner (030). A spy report on a post shows its stance (« En embuscade »). |
| Territory | Allowed on any free cell, foreign territory included, whatever the stance: a post is not a settlement (065 bans camps, outposts and cities only). The territory owner gets a stationing alert and sees the post ([§4.4](#44-posts-on-foreign-territory)). |
| Settlement arriving | A camp (`base`) of another player arriving on the cell: the post ends and its troops go home with their cargo (as 064). An own `base`: the post's troops and cargo join the new camp. |
| Beaten by a 024 attack | Attacker win: the post's troops are destroyed; the attacker's carriers take the post's cargo (100 % up to capacity, then 048 wreckage haul), the rest becomes wreckage (water lost); the post is deleted (vision snapshot, 064). Draw: the post stays with its survivors. Defender win: the post stays. |
| 024 occupation | Attacker survivors that stay on a field cell after a win (combat troops, 048) become a `halt` post (merged if one exists). It counts in the cap without a check, like automatic returns. |
| Attacks from a post | An attack whose origin is a post cell retreats there on a defender win or draw (024 retreat). The survivors merge into the post, or a new one if it is gone. If the cell is no longer free, they go home on a return trip. |

### 4.3 Actions from a post

| Action | Endpoint | Rule |
| --- | --- | --- |
| « Reprendre » | `POST /troop/post/:id/resume` | Shown only when `resume_json` is set. Creates a movement from the post cell to `resume.destination` with `resume.action` (strategy, site, stance), the **whole stack and its cargo**, through `createTroopMovement`: **every check runs again** (the target may have changed hands or vanished; same-faction ban; caravan; site; 064 knowledge; 065 ban for `base`). The movement replaces the post's slot (`replaced_movement_count: 1`): it is blocked only when the player is over the cap. |
| « Rentrer » | `POST /troop/post/:id/return` `{ location_id? }` | Return trip (`is_return`) of the whole stack and cargo to the chosen own city or outpost, by default the nearest own city (Manhattan), else the nearest outpost (064). Never checked. |
| « Prolonger » | `POST /troop/post/:id/extend` | `expires_at = now + 24 h`. |
| « Embuscade » on / off | `POST /troop/post/:id/ambush` `{ enabled, combat_strategy? }` | On: the stack must pass 024's attack composition (`combat:combat-troop-required`, `combat:scout-not-allowed-on-attack`), and `stance` becomes `ambush` ([§7](#7-embuscade)). Off: back to `hold`. Not on an `intercept` post (`post:intercept-pending`). |
| « Avancer vers… » (064) | `POST /troop/post/:id/advance` | Unchanged: an explore from the cell. |
| Any other order | `POST /troop/movement` with `origin` = the post cell | The usual wizard. A subset leaves the rest in the post. |

**Cargo on departure** (any of the above):

- A departure with the **whole stack** carries the whole cargo. It is allowed only for orders that can carry goods: `transport` (delivery), `base` to an own city or outpost (deposit), « Rentrer », « Reprendre » of such an order, and `caravan` when the cargo is exactly the lots the caravan wants. Any other order is refused with the existing `troop:movement:transport-resources-not-allowed`.
- A **subset** may leave without cargo. A `transport` subset takes the goods it names from the post's cargo (not from a stock), up to its capacity. The carriers that stay must still be able to carry what stays (transport weights, 010), otherwise `post:cargo-stranded` « Les transporteurs restants ne peuvent pas porter la cargaison ».
- `createTroopMovement` reads the origin's stock from `field_post` when the origin is a post cell (today it reads `resource_stock.getByCellId`).

### 4.4 Posts on foreign territory

Troops may halt, and posts of any stance (`hold`, `ambush`, `intercept`, reconnaissances included) may stand, on cells claimed by another player (065). Troops parked on someone's land are noticed: the territory owner is always told, and can strike back.

**When an alert is due** (`app/command/territory/post-alert.ts`): a post **appears** on a cell claimed by another player:

| Cause | Alert |
| --- | --- |
| Halt (§3), reconnaissance arrival (064), `ambush` or `intercept` arrival, an arrival after a redirection, a missed interception leaving its troops as a `hold` post, 024 occupation survivors becoming a post, a fall-back cell of §3.2 rule 4 or §7.1 | Yes, after commit. |
| The territory grows under an existing post (a camp made permanent or a city founded nearby, 065 §1) | Yes: `recomputeTerritory` lists the posts on newly claimed cells and alerts their new owner. |
| A post changes stance (`hold` ↔ `ambush`), is extended, or troops merge into an existing post | No: the owner already knows the post. |
| Boot data step of §14 (existing field stacks) | No (silent). |

**Who is alerted**: the owner of the claimed cell (065 `territory_cell`), when they are human and neither the post's owner nor one of their current alliance members (as 065 passages). The alert does **not** depend on Détection: unlike a passage, these troops stand still on the owner's land. The one exception is an **Ombre-only** post: no alert, and the post stays hidden, while the territory owner's effective Détection is below 5 (consistent with 064 and 056; owner review).

**Content**: the post's owner (`[TAG] Joueur`, faction, profile link), the cell and the time. The stance is not named in the alert; the map shows it (below). Radio ALERTE « Des troupes de [TAG] Joueur stationnent sur votre territoire en (x, y) » with « Voir sur la carte » (centres the map on the cell, 067 coordinate link) and « Lire ».

**Grouping**: as 065 §4. If the territory owner has an **unread** `territory_post` report about the **same post owner**, less than **15 game minutes** old, the new post is appended to it (up to 20) instead of creating a new report. The event is still sent, with `grouped: true`, and the radio message is replaced in place.

**Visibility**: on a cell claimed by the viewer or a current ally, a foreign post is shown in 064 sightings **whatever its stance**, with its stance (« En embuscade » included): the ambush hiding below Détection 3 (§7.3) does not apply there. The territory lies inside its owner's vision (065 §8: city vision 3 = claim 3, outpost vision 2 ≥ claim 1), so the post is En vue. Ombre-only posts follow the exception above.

**Striking back**: the post is a single-owner field stack, so the territory owner can attack it (024 `attack`) or spy it (030) like any field stack, as long as it belongs to another faction (024's same-faction ban still applies: a same-faction post is reported but cannot be attacked). When its troops leave, their movement can be intercepted while it crosses the owner's land in view (§6).

## 5. Redirection (« Modifier »)

### 5.1 Request

`POST /troop/movement/:id/redirect` `{ destination, action, combat_strategy?, site_stance?, target_movement_id? }`. The troops and the cargo are those of the movement and cannot change. `action` may stay the same (new destination only), and `destination` may stay the same (new order only).

A redirection to the **current cell** is refused (`movement:redirect-same-cell`): that is « Halte ».

### 5.2 Validation

`createTroopMovement`'s checks move into `validateMovementOrder({ player_id, action, origin, destination, move_troops, resources, combat_strategy, site_stance, target_movement_id, context: 'create' | 'redirect' | 'post' })` (`app/command/troop/movement/validate.ts`). Creation, redirection and departures from a post call it, so the rules and error codes are exactly the same:

| Check | Existing code |
| --- | --- |
| Action allowed (`exchange`, `terraform` never) | `troop:movement:action-not-implemented` |
| Attack: strategy, composition, target, same faction | `combat:strategy-required`, `combat:combat-troop-required`, `combat:scout-not-allowed-on-attack`, `combat:no-valid-target`, `combat:same-faction-attack` |
| Spy: Espionnage, scouts only, target | `intel:espionage-required`, `intel:scout-only`, `intel:no-valid-target` |
| Reinforce, support | `alliance:invalid-reinforce-target`, `alliance:combat-troops-only`, 056 support errors |
| Collect, caravan | `wreckage:cell-not-explored`, `wreckage:collector-only`, `world-event:caravan-*` |
| Caravane blindée (056) | `guild:troop-restricted` |
| Expedition site visibility | `site:already-visited`, plain explore otherwise (049, 064) |
| `base`: public site, terrain, territory (065) | `site:cell-has-site`, `outpost:terrain-not-allowed`, `territory:cell-claimed` |
| Knowledge (064) | `world:cell-unknown` (every action but `explore`, `caravan` and `intercept`) |
| Cargo | `troop:movement:transport-resources-required` (transport without cargo, unless a 056 empty pickup), `troop:movement:transport-resources-not-allowed` (cargo on an action that cannot carry it: the §4.3 list), `troop:movement:transport-capacity-exceeded` |
| Intercept, ambush | [§6](#6-intercepter), [§7](#7-embuscade) |
| Path | `movement:unreachable` |

The movement cap is **not** checked: the movement keeps its slot. Redirection-specific errors: `movement:control-not-allowed` (§3.1), `movement:redirect-same-cell`. There is no limit on the number of redirections.

### 5.3 Effects

In one transaction (`redirectTroopMovement`):

1. `position = positionAt(now)`. The leg origin is that cell (no step back: the troops do not stop there).
2. `planMovementRoute(position.cell, destination)`. The speed is recomputed **as at creation**, with the current levels and the leg origin = the current cell: Propulsion (027), faction logistics (039), relic speed (050: a `city` scope only when leaving the holding city, so it does not apply from a field cell), guild speed (056: Relais routier at the destination end only), storm and mist multiplier on the current cell and the new destination (053). A redirection is a new departure.
3. The row is updated: `action`, `destination`, `combat_strategy`, `site_id` / `site_stance` (`site_event_id` stays null), `target_movement_id`, `path` (the new leg), `leg_started_at = now + REDIRECT_REGROUP_MS`, `leg_start_cost = 0`, `arrive_at`, `is_return` (§3.1), and `concealed` (kept on an attack that stays an attack; false otherwise). `origin` and `started_at` are unchanged: reports and 024 retreats still point home, and « Départ » keeps its time.
4. After commit: the finish job is rescheduled. 065 passages: `schedulePassages(movement)` runs again on the new path (singleton keys dedupe). Jobs on cells left behind find their cell off the path and stop. Encounters: `scheduleEncounters(movement)` on the new path ([§7.2](#72-scheduling)).
5. Others:
   - the movement was an attack and is no longer aimed at the same target → `movement:incoming-withdrawn` to the former defender;
   - it is now an attack on a new target → `notifyIncomingAttack` (030 Détection, concealment and mist rules) to the new defender;
   - interceptions aimed at it are re-evaluated: a meeting cell no longer on the remaining path fails at once with « Cible perdue ». One still on it is checked when its encounter job runs: if the target now gets there before the interceptor, it fails with « Trop tard ».
6. Route and guild hooks per §3.1. Owner event `troop:movement-updated` (`redirected`).

**Why a regrouping time and no cap** (owner review). Dodging an interception by redirecting just after it is sent is part of the game: that is what Détection is for. Each redirection costs 30 s of standing still plus the part of a step already walked, so endless dodging slows the dodger down: the target pays every turn, while the interceptor gets a report each time (the previous computation fails) and may try again. No counter is needed.

## 6. Intercepter

### 6.1 Order

`POST /troop/movement` `{ action: 'intercept', origin, target_movement_id, move_troops, combat_strategy }`. The client sends no destination: the server computes the meeting cell, stores it as `destination` and returns it.

| Check | Error |
| --- | --- |
| Army as for an attack (024 composition), strategy | `combat:combat-troop-required`, `combat:scout-not-allowed-on-attack`, `combat:strategy-required` |
| Target in flight (`arrive_at > now`, finish job pending), not in a battle | `intercept:target-not-found` |
| Target hostile (owner of another faction) | `combat:same-faction-attack` |
| Target not protected: no exchange convoy, no horde (`world_event_id`) | `intercept:target-protected` |
| Target visible to the sender now (below) | `intercept:target-not-visible` (same answer as not found for an invisible movement, so its existence does not leak) |
| A meeting cell exists | `intercept:too-slow` « Interception impossible : trop lent » |
| The meeting cell is free for a post (§3.2) | Such cells are skipped by the search, never an error. |
| Movement cap | `troop:movement:limit-reached` |

**Visible** (`isMovementVisibleTo(viewer, movement, now)`, `app/query/world/sightings.ts`): any one of
- 064: a stretch of the movement inside the effective vision (own and allies' sources) with `enter_at ≤ now + SIGHTING_LOOKAHEAD_MS` and `exit_at ≥ now`; concealed, misted and (below Détection 5) Ombre-only movements are never sighted;
- 065: the viewer received a passage alert for it and `GET /world/territory/passage/:movement_id` would answer a cell;
- 030: it is in the viewer's incoming attacks and their effective Détection is ≥ 2 (origin and path shown).

The 064 knowledge gate does not apply to `intercept` (the meeting cell may be Inconnu: the player saw the movement's route).

### 6.2 Meeting cell

Pure search `findMeetingCell` (`core/troop/interception/meeting.ts`), fed by the app layer:

```text
inputs: target timeline T (path, cumulative costs, anchor, arrive_at), now,
        interceptor origin O, duration(d, cell) = travel time over path cost d to cell
        (slowest unit, every speed modifier of §5.3 step 2, storm/mist with cell as destination)
1. candidates = T.remaining(now) without the destination cell,
                keeping cells with entry_at(c) − now ≤ FIELD_POST_MAX_STAY_MS,
                at most INTERCEPT_MAX_CANDIDATES (400) in path order
2. pre-filter: lower(c) = octile(O, c) × BASE_STEP × 0.5     (cheapest step: road, never overestimates)
               drop c if octile(O, c) × BASE_STEP × 0.5 > INTERCEPT_MAX_DISTANCE
               drop c if now + duration(lower(c), c) ≥ entry_at(c)
               drop c if it is not free for the interceptor (§3.2)
               (storm and mist regions only slow: they enter through duration(), never as a filter)
3. none left → too slow
4. D = reach(O, max_distance = min(INTERCEPT_MAX_DISTANCE, max over c of the distance
                                    coverable before entry_at(c)))      (one bounded Dijkstra)
5. meeting = first c in path order with D[c] defined and now + duration(D[c], c) < entry_at(c)
6. none → too slow; else plan(O, meeting) once (A*) for the stored path
```

- `PathFinder.reach` (058, `core/world/path/finder.ts`) already returns the path distance to every cell within a bound with the same step rules as A*. One call replaces up to 400 A* searches, and `INTERCEPT_MAX_DISTANCE` = 60 × `BASE_STEP` (150 000: 60 plain steps, up to 120 on roads) bounds it to some 10 000 cells, a few milliseconds.
- **Cache**: `D` depends on the origin and the bound only, not on the troops. The estimate is called again on each change of the troop selection, so `D` is cached per process (LRU 64, 30 s, key: origin cell, bound bucket, path-finder generation, since 056 roads rebuild the grid). The target's decoded path and costs come from 064's 5 s in-flight cache.
- « Strictly before »: the interceptor must be on the cell before the target enters it. Equal times fail.
- The meeting cell is recomputed at creation and never taken from the client.

### 6.3 Waiting

- The interceptor travels as an ordinary movement (`action: intercept`, `target_movement_id`, destination = meeting cell). Like any movement it can be halted, redirected, intercepted or ambushed on the way.
- Creation schedules `field.encounter` for (target, meeting cell) at the target's entry time ([§7.2](#72-scheduling)).
- **Arrival** (`finishTroopInterceptMovement`): the cell is checked again. If it is still free and the target still has it on its remaining path with an entry time after now, the troops become a post (`kind: halt`, `stance: intercept`, `intercept_movement_id`, `intercept_meet_at`, `combat_strategy`). The movement's slot becomes the post's. Otherwise the interception fails (§6.5).
- **Warning to the target's owner** (030 rules, owner review): the interception is listed in their « Entrants » as soon as it is created, as an attack on their moving troops. Target « Vos troupes en route vers (x, y) », ETA = the meeting time, then the attacker, unit count and composition by Détection level. Created and redirected interceptions emit `movement:incoming`, and failures emit `movement:incoming-withdrawn`. `listIncomingAttacks` gains this branch: `intercept` movements and `intercept` posts whose target movement belongs to the viewer. Rationale: 030 warns about every attack on a player's troops, and Détection is the counter to interception. An ambush, by nature, warns nobody (only the stationing alert of §4.4 applies on foreign territory).

### 6.4 Encounter

When the target enters the meeting cell, the encounter job finds the `intercept` post aimed at it and resolves a field battle ([§8](#8-field-battles)) with `context: 'interception'`. The post then goes back to `stance: hold` with its survivors (`intercept_*` cleared), as a halt, and keeps its 24 h expiry.

### 6.5 Failure

The interception fails, and the interceptor's troops stay as a `hold` post on the meeting cell (or go home on a return trip if the cell is not free), with an `interception` report ([§10](#10-reports)), when:

| Case | Detected at | Report outcome |
| --- | --- | --- |
| The target halts, is redirected away from the cell, arrives, is destroyed or ends | The target's halt or redirection; otherwise the encounter job or the interceptor's arrival | `target_lost` « Cible perdue » (no position given) |
| The target would enter the cell before the interceptor arrives (the interceptor was delayed, halted then resumed, or the target was redirected onto an earlier path) | Encounter job (no post waiting) or arrival (entry time already past) | `too_late` « Trop tard » |
| The meeting cell is not free on arrival | Arrival | `cell_taken` « Case occupée » (troops go home) |
| The post expires first | Expiry | `never_came` « Cible jamais venue » |

`interception:updated` goes to the interceptor's owner. On a failure, `movement:incoming-withdrawn` goes to the target's owner.

### 6.6 Several interceptions

Any number of players may intercept the same movement on different cells. They fire in path order. Two interceptions cannot share a meeting cell, since a post needs a free cell: the second search skips cells already taken by a post of another player.

## 7. Embuscade

### 7.1 Setting up

- **Order**: `POST /troop/movement` `{ action: 'ambush', destination, move_troops, combat_strategy }`. It needs an attack army (024 composition), a known cell (064 `world:cell-unknown`), a free cell (`post:cell-not-free`), and a slot. On arrival the troops become (or merge into) a post with `stance: ambush`. If the cell is no longer free, they become a post on the previous free cell of their path (§3.2 rule 4).
- **From a post**: `POST /troop/post/:id/ambush` `{ enabled: true, combat_strategy }`.
- **No technology** (decision table). One post per cell and player, bounded by the movement cap.

### 7.2 Scheduling

Encounters use one job, **`field.encounter`** (`app/command/troop/encounter.ts`, stately, singleton key `<movement_id>:<x>,<y>`, payload: movement id and cell). It is the same pattern as 065's `territory.passage`:

1. **Movement created or redirected** (`createTroopMovement`, `redirectTroopMovement`, return trips, system and horde movements excluded per the eligibility below): the remaining path cells, origin and destination excluded, are matched against `field_post` rows with `stance = 'ambush'` in one query by coordinates. For each post whose owner is hostile to the mover, a job is scheduled at the cell's entry time.
2. **Ambush set up** (post switches to ambush, or an `ambush` arrival): the in-flight movements whose remaining path crosses the cell after now are found from 064's in-flight cache (bounding boxes first, then the decoded path), and jobs are scheduled for the hostile ones.
3. **Interception created**: one job for (target, meeting cell).

**Eligible movers** for an ambush: not owned by the post's owner, of another faction, not an exchange convoy or its carriers' return, not a horde. Ombre-only movements only when the ambusher's effective Détection is ≥ 5 (checked at run time). Every action counts, return trips included.

**At run time**:

1. Read the movement. Gone, or arrived → nothing.
2. Recompute from the timeline: the cell is not on the remaining path, or the movement already left it → nothing. Entry in the future (the movement was delayed by another encounter) → reschedule to that time.
3. Find the post on the cell: an `ambush` post hostile to the mover, or an `intercept` post aimed at this movement. None, or the post's stack can no longer attack (no combat unit left) → nothing.
4. The movement is in another encounter (a second earlier) → reschedule in 5 s.
5. Resolve the field battle ([§8](#8-field-battles)) in the job's transaction.

**Rate**: one battle per movement per post (the singleton key, and the movement moves on after the delay). Several ambushes on one path fire in the order of their cells, each against what is left. A movement whose path re-enters the same cell meets the post once.

Jobs scheduled for a post that is later removed or switched off find no ambush at run time and do nothing, so turning an ambush off needs no cancellation.

### 7.3 Visibility

An ambush post is absent from other players' sightings below effective Détection **3**, and shown with « En embuscade » from 3. Rationale: an ambush must be able to surprise, yet a player who invests in Renseignement sees the trap. Its owner and allies always see it, and so does the owner of the territory it stands on, with their allies, whatever their Détection (§4.4). Its troops are still a field stack: an attack or a spy sent to the cell finds them.

## 8. Field battles

### 8.1 Sides

| Item | Rule |
| --- | --- |
| Attacker | The post's owner and its stack (troops with `movement_id` null on the cell), strategy `field_post.combat_strategy`. |
| Defender | The mover and the movement's troops (`movement_id` = the movement), strategy `movement.combat_strategy` or `balanced`. |
| Modifiers | 027 attack and life per side (owner levels), relic `always` multipliers (050), **terrain of the cell to the attacker** (055 §7, `battle.state_json.terrain` with `side: 'attacker'`). No reinforcements (033), no city defenses (029), no shelter (028), no garrison bonus (037). |
| Rounds | Five rounds of 024, early end and draw rules unchanged. |
| Persistence | `battle` row with `context` (`interception` / `ambush`; `attack` for 024 battles), `movement_id` = the defending movement, `post_id`. The unique index on `battle.movement_id` becomes partial (`WHERE context = 'attack'`): a movement may meet several posts. `target_kind` = `movement` (new `BattleTargetKind.MOVEMENT`). |

### 8.2 Outcomes

| Result | Movement (defender) | Post (attacker) |
| --- | --- | --- |
| **Attacker wins** (defender has no combat unit left, attacker has one; a movement without combat units falls in round 1, as a 024 field stack of carriers does) | Every remaining troop is destroyed (024 field-stack win). The movement **ends**: row deleted, finish job cancelled, 065 and 068 jobs stop on their own. Cargo: the post's surviving carriers take 100 % up to capacity (024 order), then haul wreckage (048); the rest of the plastic, mushroom and plasma becomes wreckage on the cell; water left is lost. | Survivors stay; loot and haul go into the post's cargo (no return trip: the post is already where it wants to be). The stance stays `ambush`; an `intercept` post becomes `hold`. |
| **Defender wins** | Survivors **continue** (§8.3). Its carriers may haul wreckage with their free capacity into the cargo (048 winner haul). | Combat troops are gone. Non-combat survivors stay in the post (it becomes `hold`); a post left empty is deleted. |
| **Draw** (five rounds, or mutual wipe) | Survivors continue (§8.3). | Survivors stay; the stance is unchanged. |

### 8.3 Survivors continue

In the outcome transaction, when the movement has troops left:

- the dead are removed from the movement's troops;
- leg anchor per §2.2: `leg_start_cost = C_k`, `leg_started_at = t_end + FIELD_BATTLE_DELAY_MS`, `arrive_at` shifted by the same amount;
- after commit: the finish job is rescheduled. For an attack, the target's incoming entry updates on its own (its ETA is read from `arrive_at`); `movement:incoming` with the new `arrive_at` goes to the defender (030 rules) so their list refreshes. The owner gets `troop:movement-updated` (`delayed`).

The original action, destination, strategy and cargo are unchanged. A spy or an attack that arrives later resolves as usual with what is left.

### 8.4 Side effects

| System | Rule |
| --- | --- |
| Reports | A `battle` report for both owners, with `context` and the encounter block ([§10](#10-reports)). |
| Military value (034) | As 024: each side gains the resource value of the other's losses. System players are never credited. |
| Battle record (054) | The post's owner: attack won / lost / drawn. The mover: defense held / lost. Units destroyed and lost as usual. |
| Wreckage (048) | Losses of both sides become wreckage on the cell, plus the cargo left over. |
| Route trips (061) | Carriers lost leave the route at once (resolves 061's « Losses on the way »). A wiped trip pauses the route with `convoy_lost` and the battle `report_id` (resolves 061's « Lost convoy with a battle report »). |
| Guild jobs (056) | A guild delivery that is wiped out fails its job as a missed deadline does (056 §5): the job goes back to open and the deliverer **receives the usual strike** (« avertissement », `guild:struck`), with the normal job-failure report and radio line (owner review). The goods are lost or looted as any cargo. Other job movements just do not arrive. |
| Expeditions (049) | A wiped expedition ends; survivors go on to the site. |
| 064 vision | A destroyed post with vision writes its vision snapshot (064). |
| Objectives (052) | Battle deltas as for any battle. Optional achievement `ambusher` « Embusqué » ([§12](#12-objectives-ai-and-system-players)). |

## 9. WebSocket events

All emitted after commit ([`017`](../017-realtime-websocket/spec.md)):

| Event | To | Payload | Client |
| --- | --- | --- | --- |
| `troop:movement-updated` | Movement owner | `{ movement_id, event: 'removed' \| 'redirected' \| 'delayed' }` | Refetch movements, capacity, the movement detail. |
| `field-post:updated` | Post owner | `{ post_id, kind, stance, event: 'halted' \| 'arrived' \| 'merged' \| 'resumed' \| 'returned' \| 'extended' \| 'expired' \| 'lost' \| 'ambush_on' \| 'ambush_off' \| 'intercept_waiting', coordinates, report_id }` | Generalizes 064's `reconnaissance:updated`. Refetch posts and capacity; radio. |
| `interception:updated` | Interceptor's owner | `{ movement_id \| null, post_id \| null, event: 'waiting' \| 'missed', outcome?, report_id }` | Radio INFO « Interception manquée : cible perdue ». |
| `movement:incoming` | Defender (030 rules) | Unchanged shape; now also for a redirected attack's new target, a delayed attack's new ETA and an interception aimed at the player's troops. | Refetch « Entrants ». |
| `movement:incoming-withdrawn` (new) | Former defender, when they could see the entry (effective Détection ≥ 1, not concealed, not misted) | `{ player_id, movement_id }` | Drops the row from « Entrants ». |
| `battle:finished` | Both owners | Unchanged (024) | Report badge, radio. |
| `world:vision-changed` | Owner and allies | Unchanged (064) | When a post with vision appears or disappears. |
| `territory:post` (new) | The territory owner (§4.4), whatever their Détection | `{ player_id, report_id, post_id, post_owner: { id, name, alliance_tag }, coordinates, at, post_count, grouped }` | Radio ALERTE « Des troupes de [TAG] Joueur stationnent sur votre territoire en (x, y) » with « Voir sur la carte »; replaced in place when grouped; refetch sightings. |

`movement:incoming-withdrawn` tells the defender nothing their list would not show on its next refetch: the entry would vanish anyway. The radio says nothing.

## 10. Reports

| Report | Change |
| --- | --- |
| `battle` | `ReportBattleMetadata` gains `context: 'attack' \| 'interception' \| 'ambush'` and, for field encounters, `encounter: { movement_action, movement_continued, delay_ms, cargo_looted: Resource, cargo_wrecked: Resource }`; `target_kind` may be `movement`. `origin` = the movement's origin, `destination` = the encounter cell (both reports). Web titles: post side « Interception réussie en (x, y) » / « Embuscade en (x, y) »; movement side « Vos troupes ont été interceptées » / « Vos troupes sont tombées dans une embuscade », with « Elles poursuivent leur route (retard 5 min) » or « Elles ont été anéanties ». |
| `territory_post` (new) | `report_territory_post` (`report_id`, `post_owner_player_id` as the grouping key, `metadata_json`: `post_owner: { id, name, alliance_tag, faction_code }`, `posts: [{ post_id, x, y, at }]`). Title « Troupes sur votre territoire ». Generic `origin` and `destination` hold the first post's cell (on the owner's own land, so nothing is revealed). One line per post: « 14:02 — (40, 12) » with « Voir sur la carte ». |
| `interception` (new) | `report_interception` (`report_id`, `outcome` `target_lost` / `too_late` / `cell_taken` / `never_came`, `target_owner_player_id`, `x`, `y`). Title « Interception manquée ». The interceptor's owner only. |

Halts, redirections and resumptions write no report: they are the player's own actions, shown in the movement list and the radio.

## 11. HTTP and API client

| Method | Path | Notes |
| --- | --- | --- |
| `POST` | `/troop/movement/:id/halt` | → `{ post_id: string \| null, joined: 'post' \| 'garrison' \| 'host', coordinates }`. Errors `troop:movement:not-found`, `troop:movement:not-owner`, `movement:control-not-allowed` (`reason`). |
| `POST` | `/troop/movement/:id/redirect` | `{ destination?, action?, combat_strategy?, site_stance?, target_movement_id? }` → `{ movement_id, arrive_at, path, meeting? }`. Errors of §5.2, `movement:redirect-same-cell`, `movement:control-not-allowed`. |
| `POST` | `/troop/movement` | New actions `intercept` (`target_movement_id`, no `destination`) and `ambush`. Answer adds `meeting: { coordinates, meet_at }` for `intercept`. Origin may be a post cell (whole stack replaces the post's slot). |
| `POST` | `/troop/movement/estimate` | Accepts `intercept` (with `target_movement_id`) → `interception: { coordinates, meet_at, arrive_at, wait_ms } \| null` and `intercept_error: 'too_slow' \| null` instead of a plain duration. Accepts `movement_id` for a redirection preview: origin = the current cell, regrouping included. Accepts a post cell as origin. |
| `GET` | `/troop/movement`, `/troop/movement/:id` | Add `leg_departure_at`, `leg_start_index`, `paused_until`, `target_movement_id`, `controls: { can_halt, can_redirect, reason }`; the detail adds `current`. |
| `GET` | `/troop/movement/incoming` | Adds interceptions aimed at the viewer's troops (`kind: 'interception'`, `target_movement_id`, ETA = meeting). |
| `GET` | `/troop/post` | Generalizes 064's `/troop/reconnaissance`: `{ posts: [{ id, kind, stance, coordinates, troops, cargo, resume, combat_strategy, intercept: { meet_at } \| null, arrived_at, expires_at, site, vision_radius }] }`. |
| `POST` | `/troop/post/:id/resume`, `/return`, `/extend`, `/ambush`, `/advance` | §4.3. Errors: `post:not-found`, `post:no-resume`, `post:intercept-pending`, `post:cargo-stranded`, `post:cell-not-free`, plus the creation errors. 064's `/troop/reconnaissance/*` paths are renamed; the API client is the only consumer. |
| `GET` | `/communication/report/:id` | `battle` with `context` and `encounter`; new `interception` and `territory_post` metadata (§10). |
| `GET` | `/world/sightings` | `stacks[].reconnaissance` → `stance` (§4.2); ambush posts filtered by Détection except on the viewer's or an ally's territory (§4.4); `movements[].id` usable as `target_movement_id`. |

New errors (`web/known-error-codes.ts`, `helpers/error-translations.ts`):

| Code | FR copy |
| --- | --- |
| `movement:control-not-allowed` | « Ce mouvement ne peut pas être modifié ni arrêté. » (+ the reason: « Convoi de bourse », « Bataille en cours », « Expédition en attente de décision », « Convoi d'aménagement », « Livraison de guilde ») |
| `movement:redirect-same-cell` | « Choisissez une autre case, ou faites halte ici. » |
| `intercept:target-not-found` / `intercept:target-not-visible` | « Ce mouvement n'est plus visible. » |
| `intercept:target-protected` | « Ce mouvement ne peut pas être intercepté. » |
| `intercept:too-slow` | « Interception impossible : trop lent. » |
| `post:not-found` | « Ce poste n'existe plus. » |
| `post:no-resume` | « Aucun ordre à reprendre. » |
| `post:intercept-pending` | « Ces troupes attendent une interception. » |
| `post:cargo-stranded` | « Les transporteurs restants ne peuvent pas porter la cargaison. » |
| `post:cell-not-free` | « Une autre armée ou un établissement occupe cette case. » |

API client: `client.troop.movement.halt / redirect`, `client.post`, `PostError`, `InterceptError`, `MovementAction.INTERCEPT / AMBUSH`, `PostKind`, `PostStance`, the constants of §13, report and event types.

## 12. Objectives, AI and system players

- **Objectives (052, optional, may ship later)**: counter `field_encounters_won` (battles won as the post side), public achievement `ambusher` « Embusqué »: bronze 5, silver 25, gold 100. Halts and redirections count nothing; arrivals count as today.
- **Hordes (053)**: never intercepted nor ambushed, by anyone, and they never intercept: their battles feed the event score and their waves are announced by the event. Harrow's army that joins the waves (058 §8) travels as horde movements and follows the same rule.
- **Being intercepted**: system-player movements (hordes excepted) can be intercepted and ambushed like anyone's. A delayed AI movement is read live by the planner; a wiped one is a lost battle (058 memory and battle record as today).

### 12.1 AI policy (058)

The AI uses halts, redirections, interceptions and ambushes through the 058 pipeline (`collectAiState` → `generateGoalPlans` → `planSystemPlayerSteps` → `executeSystemStep`), with four new step kinds and the same commands, gates and cap as humans. It stays small and bounded: no new search beyond the server's bounded meeting-cell search, evaluated on a slow cadence.

**What the AI may know.** AI empires ignore the fog for their own planning (064), but they only react to movements a human in their place could know about: their **incoming attacks** as `TroopMovementIncomingQuery` shows them at their own Détection (030), with the path from Détection 2. The server's `isMovementVisibleTo` check of §6.1 applies to them unchanged. They do not read 064 sightings or territory alerts in v1.

| Behaviour | Goal and step | Rule |
| --- | --- | --- |
| **Defensive interception** | New reaction `intercept` in `reactToAttack` (`core/player/system/goal/defense.ts`), under the `defend` goal (priority 1000); step `{ kind: 'intercept', origin, target_movement_id, troops, strategy }` on the movement queue | Order of reactions: `hold` → **`intercept`** → `reinforce` → `evacuate` → `accept`. For each incoming attack (not a horde) whose path is shown (Détection ≥ 2), when the target's garrison would not hold alone or the target is an outpost or field stack: the interceptor is the idle combat troops (no troop reserved for routes, staffing or exchange) of the own city or outpost nearest to the target. The field battle is simulated with 058's `simulateAttackCommit` (interceptor as attacker, the attacker's troops as defender: known composition from Détection 4, otherwise 058's estimate of the reported count or 20 of the AI's first combat unit, terrain to the attacker). The interception is sent only when the simulation wins **and** the interceptor's army power (058 `armyPower`) is at least `intercept_margin` × the attacker's (Alpha 1.3, Harrow 1.2). Troops left in the origin must still hold against the strongest threat of the last 7 days, as for 058's defense ratio. The meeting cell is computed by the server at execution: `intercept:too-slow` and every other domain refusal are skipped attempts (058). |
| **Ambush** | New goal `ambush`; step `{ kind: 'ambush', origin, destination, troops, strategy }` | Active when the `army` goal is done, no threat is pending, the AI has **no ambush post** (cap **1 per AI**), and an attacker of the last 7 days has at least `ambush_min_attacks` attacks recorded in memory (Alpha 2, Harrow 1). The cell is on that attacker's **recorded approach route** (the path of its latest incoming attack, kept in memory from the Détection 2 view): the first cell, counting back from the target settlement, that is 3 to 5 Manhattan steps away from it, free (§3.2) and passable. Troops: `ambush_army_share` of the combat power of the nearest city (Alpha 0.25, Harrow 0.35), never taking the city below the troops its 058 defense ratio keeps. Strategy `hold_the_line` (the post fights where it stands). The post is not extended: it expires after 24 h and comes home, and the goal may post a new one later. Priority: Alpha 40, Harrow 70 (below `defend`, `army` and `found_city`, above `trade`). |
| **Redirect a losing attack** | Step `{ kind: 'redirect', movement_id, destination, action: 'base' }` (instant queue) | For each own `attack` in flight whose target received a **spy report newer than the attack's departure** (058 spies before attacking and keeps spying), the battle is simulated again with the new report. If it now loses, the attack is redirected home: a `base` to the nearest own city. |
| **Recall to defend** | Same `redirect` step | When `reactToAttack` would answer `evacuate` or `accept` for a city, and one of the AI's own outgoing attacks or raids left from that city can get back before the incoming attack (estimate from the current cell) and turn the simulated battle, it is redirected home. Evaluated before `reinforce` from another city. |
| **Posts left over** | Step `{ kind: 'post_return', post_id }` (instant queue) | A `hold` post of the AI (after an interception, a missed interception, a defender win against its ambush) goes home at the next tick (« Rentrer »). AI ambush posts are left to expire. The AI never halts its own movements otherwise. |

**Limits and cadence.**

- Every step goes through `createTroopMovement` or the control commands of §3–§5, so the movement cap, the 058 movement budget and `SYSTEM_MAX_ACTIONS_PER_TICK` apply. Posts count in the cap like anyone's.
- Interception is evaluated when an incoming attack first appears, then at most every **15 game minutes** per attack, and at most **2 open interceptions per AI** (memory `intercept_attempts`: movement id and time). Each evaluation runs one simulation in the planner and at most one server meeting-cell search (bounded, §6.2) at execution.
- The ambush goal is evaluated at most **once per game hour** (memory `last_ambush_check_at`); its cell choice reads one recorded path, with no pathfinding beyond the order itself.
- The redirect checks look only at the AI's own attacks in flight (a handful) and the spy reports already in the snapshot.
- AI posts follow §4 like anyone's. AI empires are system owners, so no stationing alert or passage alert is generated for them (065). An AI ambush on a human's territory alerts that human.

**Snapshot and memory.** `collectAiState` adds the path of each incoming attack (Détection ≥ 2), the AI's own posts (stance, troops) and its own attacks in flight with their departure time and current cell. `SystemPlayerMemory` adds `approach_routes` (attacker, compressed path, time, last 7 days), `intercept_attempts` and `last_ambush_check_at`. The admin AI page (058 §9) shows the new goal, steps and skip reasons with no other change.

**Persona weights** (`core/player/system/ai-profile.ts`):

| Weight | Alpha (rival empire) | Harrow (raider) |
| --- | --- | --- |
| `intercept_margin` | 1.3 | 1.2 |
| `ambush_priority` | 40 | 70 |
| `ambush_min_attacks` | 2 | 1 |
| `ambush_army_share` | 0.25 | 0.35 |

## 13. Constants

`core/troop/post/constant.ts` and `core/troop/interception/constant.ts`, exported by the API client:

| Constant | Value | Role |
| --- | --- | --- |
| `FIELD_POST_MAX_STAY_MS` | 24 h, not scaled | Stay of every post (= 064's `RECONNAISSANCE_MAX_STAY_MS`, renamed). |
| `REDIRECT_REGROUP_MS` | 30 s, scaled | Pause before a redirected leg (owner review). No limit on the number of redirections. |
| `FIELD_BATTLE_DELAY_MS` | 5 min, scaled | Delay of a movement that survives an encounter (owner review). |
| `INTERCEPT_MAX_DISTANCE` | 60 × `BASE_STEP` | Bound of the interceptor's search. |
| `INTERCEPT_MAX_CANDIDATES` | 400 | Path cells examined. |
| `AMBUSH_SIGHTING_DETECTION` | 3 | Détection needed to see an ambush. |
| `POST_SCOUT_VISION_RADIUS` | 1 | Vision of a post with a scout (0 otherwise). |
| `MEETING_REACH_CACHE` | 64 entries, 30 s | Dijkstra cache. |

## 14. Persistence and migration

Migration **`000NN_movement_control`**, number: **next free at implementation** (066 took 00038, 064 took `00039_fog_and_reconnaissance`; 065 takes the next one). It must follow 064's and 065's migrations. 064 already created `field_post` in its 068 shape (`kind` `reconnaissance` / `halt`, `stance` `hold` / `ambush` / `intercept`, `combat_strategy`, `intercept_movement_id`, `intercept_meet_at`, cargo, `resume_json`) with the `(stance, x, y)` and `(x, y)` indexes: this migration only adds what 068 needs beyond it.

| Change | Detail |
| --- | --- |
| `field_post` | Rename of 064's `reconnaissance` (or created by 064 with these columns) + `kind text not null default 'reconnaissance' check in ('reconnaissance','halt')`, `stance text not null default 'hold' check in ('hold','ambush','intercept')`, `combat_strategy text null`, `intercept_movement_id uuid null`, `intercept_meet_at timestamptz null`, `plastic`, `mushroom`, `plasma`, `water` (numeric not null default 0), `resume_json jsonb null`. Index on (`stance`, `x`, `y`) for the ambush match. |
| `movement` | `leg_started_at timestamptz null`, `leg_start_cost double precision not null default 0`, `target_movement_id uuid null` (no foreign key). `arrive_at` comes from 064 (added here if absent). |
| `battle` | `context text not null default 'attack'`, `post_id uuid null`; `battle_movement_id_unique_idx` replaced by a partial unique index `WHERE context = 'attack'`. Code that finds « the battle of an attack movement » (movement list `battle_id`, outcomes) filters on `context = 'attack'`. |
| `report_interception` | `report_id uuid primary key references report(id) on delete cascade`, `outcome text not null`, `target_owner_player_id uuid null references player(id) on delete set null`, `x`, `y`. Report type `interception`. |
| `report_territory_post` | `report_id uuid primary key references report(id) on delete cascade`, `post_owner_player_id uuid null references player(id) on delete set null` (grouping key), `metadata_json jsonb not null`. Report type `territory_post`. |
| `report_battle` | Metadata JSON gains `context` and `encounter` (no column change if stored as JSON; otherwise `context text not null default 'attack'`, `encounter_json jsonb null`). |
| Existing field stacks | Data step at boot (`ensureFieldPosts`, `data_backfill` key `field_posts`, since migrations never import app code, 054): every human player's stationary troops on a cell without a settlement and without a post become a `halt` post (`expires_at` = deploy + 24 h, no resume order, no cargo). |

Down: drop the new columns, `report_interception` and `report_territory_post`, restore the full unique index (run with no encounter battle stored), rename `field_post` back to `reconnaissance` after deleting non-reconnaissance rows (their troops stay as bare field stacks).

**Jobs** (018): `field.encounter` (stately, singleton `<movement_id>:<x>,<y>`), `field-post.expire` (renamed from 064's `reconnaissance.expire`, singleton = post id; a run whose `expires_at` moved is ignored).

**Deploy**: movements in flight have `leg_started_at` null (timed from `started_at`) and can be halted and redirected at once. Ambushes only see movements created after them, or found by the in-flight scan of §7.2.

## 15. Web UI

### Movements panel (`apps/web/src/modules/movement/`)

- **Rows and details** (`list/row.tsx`, `details/index.tsx`): own movements get « Halte » and « Modifier » when `controls.can_halt` / `can_redirect`, otherwise the reason as a tooltip. « Halte » is a 067 **`ConfirmButton`** (in place, two steps) with the consequence line « Les troupes s'arrêtent en (x, y) et y restent 24 h au plus. », plus « La route sera mise en pause. » for a route trip, « Le contrat de guilde attend ces troupes. » when relevant, and « L'eau transportée sera perdue. » for a halt onto an outpost. « Modifier » opens the wizard (below). The details show « Position actuelle (x, y) » (067 coordinate link), « Regroupement : 0:42 » or « Retardé jusqu'à 14:20 » while `paused_until` is set, and for an interception « Rencontre prévue en (x, y) à 14:05 ».
- **Tab « Sur le terrain (N) »** (renames 064's « Reconnaissance » tab, `list/tabs.tsx`; new `post/{hooks,row,details}.tsx` replacing 064's `reconnaissance/*`): two groups, « Reconnaissances » and **« Haltes et embuscades »**. Each row shows the cell, troops, cargo icons, stance badge (« En halte », « En embuscade », « En interception »), time left (« Rentre seule dans 17 h ») and buttons « Reprendre » (when a resume order exists, with its label « Reprendre : Attaque sur (40, 12) »), « Rentrer » (home picker), « Embuscade » on / off (a toggle; off when the stack cannot attack, with the reason), « Prolonger », « Envoyer… » (wizard from the post) and « Avancer vers… » for reconnaissances.
- **« Entrants »**: interceptions aimed at the player's troops (« Interception de vos troupes vers (x, y) »), with Détection-gated fields; incoming attacks shown with their path (Détection ≥ 2) offer « Intercepter ».
- **Cap meter**: « dont N sur le terrain ».

### Send wizard (`send/index.tsx`, `send/step-order.tsx`, `send/actions.ts`, `send/step-summary.tsx`, `send/recap-panel.tsx`, `api/estimate.ts`)

- **Redirection mode** (`?redirect=<movement_id>`): origin « Position actuelle (x, y) », troops and cargo shown locked, the player picks a destination and an order. Step 2 offers the actions §5.2 allows for those troops and that cargo. The summary shows the estimate from the current cell, and the regrouping (« Regroupement : 30 s »). « Envoyer » becomes « Modifier l'ordre ».
- **Post origin**: troops limited to the post's stack, cargo from the post's cargo, « Reprendre » as a shortcut.
- **« Intercepter »** (`?action=intercept&target=<movement_id>`): no destination step. Step 2 picks troops and strategy. The summary shows « Rencontre en (x, y) à 14:05 — vos troupes y seront à 13:58 (attente 7 min) », or « Interception impossible : trop lent » with « Envoyer » disabled. The estimate is refetched on each troop change.
- **« Embuscade »** on a known free cell: attack army and strategy. Summary « Vos troupes attaqueront toute troupe ennemie qui traversera cette case (24 h, prolongeable). Cachées sous Détection 3. ».

### Map (`apps/web/src/modules/map/`)

- **Markers** (`layers/markers.tsx`, `markers.ts`): own posts by stance (halt flag, ambush with a dashed ring, interception with a target ring and a line to the meeting time), with the stack size; foreign stacks in view by `stance` (ambush only when sent).
- **Movement tokens** (`layers/movements.tsx`, `movements.ts`, `token.ts`): own tokens and foreign sighting tokens become **selectable**. An own token opens a menu « Modifier » / « Halte » (the same `ConfirmButton`) / « Détails ». A hostile foreign token opens « Intercepter » (wizard prefilled), or the reason when it cannot be targeted (« Allié », « Même faction », « Convoi de bourse »). Tokens wait on their anchor cell while `paused_until` is set.
- **Cell menu** (`cell-menu.tsx`): « Embuscade » on a known free cell; on a cell with an own post, the post's actions.
- **Legend** (`legend.tsx`): « Halte · Embuscade · Interception ».

### Elsewhere

- Reports (`modules/communication/report/`): encounter titles and block in battle details, new `interception-details.tsx`, translations; `territory_post` details in 065's territory module (`modules/territory/post-report-details.tsx`: post owner, one line per post with time, cell and « Voir sur la carte »).
- Radio (057): INFO on halts, expiries and missed interceptions; ALERTE when own troops fall into an ambush or are intercepted (from the battle report); ALERTE « Des troupes de [TAG] Joueur stationnent sur votre territoire en (x, y) » on `territory:post`, with « Voir sur la carte » and « Lire », replaced in place when grouped (id `territory-post-<report_id>`).
- Errors (`helpers/error-translations.ts`): §11.

## Testing

| Area | Tests |
| --- | --- |
| Timeline | `entryAt` and `positionAt` from cumulative costs; waiting on the anchor during regrouping and battle delay; after a redirection (new path, cost 0); after a battle (`leg_start_cost = C_k`, remaining duration kept); 064 `visibleStretches` and 065 entry times read through it. |
| Halte scope | Every row of §3.1: allowed actions and returns; refused exchange convoys and carriers' return, attack in battle, movement in an encounter, waiting expedition, terraform, guild delivery, system and horde movements, not owner. |
| Halte cell | Free cell → new post with cargo and resume order; own post → merge (kind, resume kept or cleared, expiry reset); own city / outpost → garrison and stock (outpost water lost); foreign settlement or stack → step back to the latest free crossed cell; back to the origin settlement → garrison; recall halted at the host → stationed again. |
| Halte effects | Finish job cancelled; a late finish job swallowed; passage and encounter jobs do nothing; slot transferred; defender gets `movement:incoming-withdrawn` (Détection ≥ 1 only, not concealed); interception aimed at it fails with `target_lost`; route paused `convoy_diverted`, carriers removed, `on_trip` cleared; halted explore maps path + disc, no trouvaille, post kind per `canStay`; halted expedition keeps the visit. |
| Posts | Cap counts posts; expiry sends troops home with cargo; extend; vision 1 with a scout, 0 without; « Reprendre » re-validates (target captured → error, same faction, site used, caravan gone, territory) and replaces the slot; « Rentrer » to nearest city or chosen place; any order from the cell; cargo rules on whole-stack and subset departures, `post:cargo-stranded`; 064's `use-actions` gone; foreign camp arriving sends them home, own camp absorbs; attack retreat to a post cell; occupation survivors become a post; migration data step. |
| Post in battle | 024 attack on a post: attacker loots 100 % of the cargo up to capacity, wreckage for the rest, water lost; post deleted on loss, kept on draw. |
| Redirection | Same scope as Halte; same row and id; new path from the current cell; regrouping; modifiers recomputed with the field origin (no city relic scope); `arrive_at`; finish job rescheduled; passages and encounters scheduled on the new path, old ones stop; 30 s regrouping on every redirection and no limit on their number; same cell refused; every validation of §5.2 with its existing code (composition, cargo, same faction, `world:cell-unknown`, `territory:cell-claimed`, Espionnage, site visibility); attack redirected → withdrawn for the old defender, incoming for the new one; `is_return` and `concealed` rules; interceptions re-evaluated (`target_lost` at once, `too_late` at the job). |
| Meeting cell | Earliest reachable cell; strictly before; destination and origin excluded; non-free cells skipped; octile pre-filter never drops a reachable cell; bound by distance and 24 h; storm multiplier per candidate; one `reach` per origin, cache hit on a troop change; `too_slow`; recomputed at creation. |
| Interception | Visibility sources (sighting, passage, Détection 2 incoming) and refusals (concealed, misted, Ombre-only below 5, invisible = not found); hostile only; exchange convoys and hordes protected; cap; arrival → `intercept` post; encounter at entry; failures `target_lost`, `too_late`, `cell_taken`, `never_came` with reports; target owner's « Entrants » per Détection; several interceptions in path order. |
| Ambush | Order and post toggle; composition; known and free cell; scheduling at creation and redirection, and the in-flight scan at setup; eligibility (other faction, every action, returns, route trips; not same faction, not exchange, not horde; Ombre-only from Détection 5; concealed and misted caught); destination and origin cells excluded; one battle per movement per post; several ambushes in order with delays; switched off → nothing; hidden from sightings below Détection 3, shown on the viewer's or an ally's territory. |
| Foreign territory | Halt, reconnaissance arrival, `ambush` and `intercept` arrival, arrival after a redirection, missed interception and occupation survivors on a claimed cell → stationing alert to the territory owner at Détection 0 and above (report, `territory:post`, radio); territory grown under an existing post → alert; stance change, extension and merge → no alert; post owner's allies and the owner themself → no alert; system territory owners → nothing; boot data step silent; grouping per post owner within 15 game minutes and unread (up to 20, `grouped: true`); post visible to the territory owner and allies whatever its stance (ambush shown below Détection 3); Ombre-only post hidden and not alerted below Détection 5; owner can attack (other faction) or spy the post, same-faction post reported but not attackable. |
| Field battle | Sides and strategies; terrain to the post side; no reinforcements or defenses; attacker win destroys the movement, loots cargo 100 % then hauls, wreckage, water lost; defender win and draw → survivors continue with `FIELD_BATTLE_DELAY_MS`, finish job rescheduled, incoming ETA updated; post outcomes per §8.2; battle with `context` and `post_id`; partial unique index; military value, battle record; route hooks with `report_id`; a wiped guild delivery fails its job with the usual strike, failure report and radio line; reports for both sides. |
| AI (058) | `reactToAttack` answers `intercept` only when the simulation wins with the persona margin and the garrison would not hold alone (or the target is an outpost or field stack), never against a horde or an attack without a path (Détection < 2), never taking the origin below its defense need; `intercept:too-slow` is a skipped attempt; 15-minute re-evaluation and 2 open interceptions per AI; `ambush` goal active only with the army goal done, no threat, no ambush post, enough recorded attacks per persona; ambush cell 3–5 steps from the target on the recorded approach route, free and passable; once per game hour; troop share and defense floor; `redirect` home of an attack that a newer spy report makes losing; recall of an army that gets back in time and turns the battle; `post_return` of leftover `hold` posts; AI intercepts and ambushes other AIs; no stationing or passage alert for AI owners; persona weights; execute maps each new step to its command and records skips. |
| HTTP | Halt and redirect handlers and errors; estimate with `intercept` and `movement_id`; list and detail fields; post endpoints; sightings `stance` and the territory exception; `territory_post` report metadata; error codes registered. |
| Migration | Up / down; rename from `reconnaissance`; partial index; `report_territory_post`; boot data step runs once. |
| Web | Row and detail buttons and `ConfirmButton` consequences; « Sur le terrain » tab groups and actions; wizard redirection mode (locked troops and cargo, origin label, regrouping), post origin, intercept summary and too-slow state, ambush summary; map token menus (own and foreign), post markers by stance, cell menu « Embuscade »; « Entrants » interceptions and « Intercepter »; report details; WS listeners. |

## Files

| Area | Paths |
| --- | --- |
| Domain (new) | `apps/server/src/core/troop/movement/timeline.ts` (+ spec), `apps/server/src/core/troop/post/{entity,service,constant,error}.ts` (from 064's `core/troop/reconnaissance/*`), `apps/server/src/core/troop/interception/{meeting,constant,error}.ts` (+ `meeting.spec.ts`) |
| Domain (changed) | `core/troop/constant/movement-action.ts` (`INTERCEPT`, `AMBUSH`), `core/troop/movement/entity.ts` (leg anchor, `target_movement_id`, `controlBlocker()`), `core/troop/error.ts`, `core/troop/service.ts`, `core/combat/value/battle-target-kind.ts` (`MOVEMENT`), `core/combat/entity/battle.ts` (`context`, `post_id`), `core/combat/service.ts` (terrain side), `core/communication/value/report-type.ts` (`interception`), `core/events.ts`, `core/objective/{counter,constant/achievement}.ts` (optional) |
| Commands (new) | `apps/server/src/app/command/troop/movement/{control,validate}.ts` (halt, redirect; shared validation), `app/command/troop/movement/finish/{intercept,ambush}.ts`, `app/command/troop/post/{resume,return,extend,ambush,advance,expire,merge}.ts`, `app/command/troop/encounter.ts` (schedule, run, outcomes), `app/command/troop/post/ensure.ts` (boot data step), `app/command/territory/post-alert.ts` (stationing alerts and grouping) |
| Commands (changed) | `app/command/troop/movement/{create,shared,rebase,attack-target,spy-target}.ts`, `app/saga/finish/movement.ts` (routing of `intercept` and `ambush`), `app/saga/finish/attack.ts`, `app/command/combat/{advance-round,apply-battle-outcomes}.ts`, `app/command/territory/passage.ts` (065, timeline), `app/command/route/hooks.ts` (061: diverted, losses, lost with report), `app/command/guild/trigger.ts` (056: delivery guard, failure with the usual strike), `app/command/expedition/*` (049 halted expedition), `app/command/troop/movement/finish/{explore,base}.ts`, `app/service.ts` (`getMovementCapacity`) |
| Queries | `app/query/troop/movement/{list,get,estimate,incoming,capacity}.ts`, new `app/query/troop/post/list.ts`, `app/query/world/sightings.ts` (064: `isMovementVisibleTo`, stance, ambush filter, timeline), `app/query/communication/report/get.ts` |
| Jobs | `apps/server/src/adapter/job-queue/troop/{encounter,post-expire}.ts`, `adapter/job-queue/troop/finish-movement.ts` (reschedule helper), `adapter/job-queue/{job-queue,register-workers}.ts`, `app/port/job-queue.ts` |
| Ports | `app/port/route.ts` (065's `cumulativeCosts`; `reach` exposed for the meeting search), `adapter/route/*` |
| AI (058) | New `apps/server/src/core/player/system/goal/{interception,ambush,redirect}.ts` (+ specs); changed `core/player/system/goal/{generator,defense,type,memory-update}.ts`, `core/player/system/{planner,memory,ai-profile,constants}.ts`, `app/command/player/system/execute.ts` (steps `intercept`, `ambush`, `redirect`, `post_return`), `app/query/player/system/ai-state.ts` (incoming paths, own posts, own attacks in flight); tests `core/player/system/goal/{interception,ambush,redirect,generator,decisions,memory-update}.spec.ts`, `core/player/system/ai-profile.spec.ts`, `app/command/player/system/tick.spec.ts` |
| Persistence | `apps/server/src/adapter/database/migrations/000NN_movement_control.ts`, `adapter/database/types.ts`, `adapter/database/repository/{field-post,movement,battle,report,territory,index}.ts`, `app/port/repository/{field-post,generic}.ts` |
| HTTP | `apps/server/src/web/handler/troop/movement/{halt,redirect,create,estimate,list,get,incoming}.ts`, new `web/handler/troop/post/index.ts`, `web/handler/world/sightings.ts`, `web/router.ts`, `web/ws.ts`, `web/known-error-codes.ts`, `app/event-bus.ts` |
| API client | `packages/api-client/src/endpoints/troop/movement/{halt,redirect,create,estimate,list,get,incoming}.ts`, new `endpoints/post/*`, `endpoints/world/sightings.ts`, `endpoints/communication/report/get.ts`, `src/{index,events}.ts` |
| Web | `apps/web/src/modules/movement/{page,translations}.ts(x)`, `movement/list/{tabs,table,row,incoming-row}.tsx`, `movement/details/index.tsx`, `movement/incoming/details.tsx`, new `movement/post/{hooks,row,details}.tsx`, `movement/send/{index,actions,step-order,step-summary,recap-panel,search}.ts(x)`, `movement/api/estimate.ts`; `apps/web/src/modules/map/{movements,markers,token,cell-menu,legend,page}.ts(x)`, `map/layers/{movements,markers}.tsx`; `apps/web/src/modules/communication/report/{details,translations}.ts(x)`, new `interception-details.tsx`; `apps/web/src/modules/territory/{ws-listener,post-report-details}.ts(x)` (065 module); `apps/web/src/helpers/error-translations.ts`; radio messages in `apps/web/src/ui/shell/` |
| Tests | `core/troop/movement/timeline.spec.ts`, `core/troop/interception/meeting.spec.ts`, `core/troop/post/service.spec.ts`, `app/command/troop/movement/control.spec.ts`, `app/command/troop/post/lifecycle.spec.ts`, `app/command/troop/encounter.spec.ts` on a new `app/test-support/field-world.ts` (in-memory world with paths and jobs), `adapter/database/repository/field-post.spec.ts` (migration up / down, partial index), handler specs; web tests next to each changed module |
| Docs | `CONTEXT.md`, [`specs/README.md`](../README.md) |

## Updates to other specs

On implementation, add a « Halte, redirection et interception (slice 068) » section or line to:

| Spec | Update |
| --- | --- |
| [`010`](../010-troop-movement-combat/spec.md) | Halt and redirect endpoints; actions `intercept` and `ambush`; leg anchor columns and the timeline; finish job rescheduled on redirection and delay; origin may be a post cell (cargo from the post); `controls`, `current`, `paused_until` on reads. |
| [`012`](../012-communication-reports/spec.md) | `battle` metadata `context` and `encounter`; new type `interception`. |
| [`017`](../017-realtime-websocket/spec.md) | `troop:movement-updated`, `field-post:updated` (replaces `reconnaissance:updated`), `interception:updated`, `movement:incoming-withdrawn`; wider use of `movement:incoming`. |
| [`018`](../018-app-composition-jobs/spec.md) | `field.encounter`, `field-post.expire`; boot `ensureFieldPosts`. |
| [`024`](../024-player-combat-pvp/spec.md) | Decision « no manual intercept from other cells » **replaced**: field encounters (interception, ambush) with the post as attacker, terrain to the post side, the movement's strategy or `balanced`, survivors continuing after a 5 min delay. `BattleTargetKind.MOVEMENT`, `battle.context`, partial unique index. Cargo of a post or movement looted at 100 % up to capacity. Occupation survivors on a field cell become a halt post; attacks from a post retreat to it. |
| [`028`](../028-command-center-shelter/spec.md) | Every field post holds a slot; a halt transfers the slot; a redirection keeps it. |
| [`030`](../030-intelligence/spec.md) | Interceptions aimed at the player's troops listed in « Entrants » by Détection level; `movement:incoming-withdrawn`; Détection 3 reveals ambushes in sightings; Détection 5 lets ambushes catch Ombre-only movements; incoming attacks with a path (Détection ≥ 2) can be intercepted; stationing alerts on one's territory need no Détection. |
| [`033`](../033-alliances/spec.md) | A halted recall at its host is stationed again. |
| [`034`](../034-rankings/spec.md) / [`054`](../054-player-profiles/spec.md) | Field encounters credit military value and the battle record (post side as attacker, movement as defender). |
| [`045`](../045-movements-revamp/spec.md) | Out-of-scope line « Cancelling or redirecting a movement under way (not a game rule) » **removed**; details « No cancel » replaced by « Halte » (067 `ConfirmButton`) and « Modifier »; wizard redirection mode (current position, locked troops and cargo), post origin, « Intercepter » and « Embuscade » actions; « Sur le terrain » tab with « Haltes et embuscades »; « Entrants » interceptions; the convoy copy « ni modifié ni intercepté » stays true. |
| [`048`](../048-battle-wreckage/spec.md) | Field encounters leave wreckage; cargo not looted becomes wreckage (water lost); the post side keeps loot and haul in its cargo (no return trip). |
| [`049`](../049-exploration-sites-events/spec.md) | A waiting expedition cannot be halted or redirected; an expedition halted on its way keeps its visit; « Reprendre » re-validates the site. |
| [`050`](../050-relics/spec.md) | Concealed attacks cannot be intercepted but are caught by ambushes; a redirected attack keeps `concealed`; city-scoped relic speed does not apply to a leg leaving a field cell. |
| [`052`](../052-quests-and-achievements/spec.md) | Optional counter `field_encounters_won` and achievement `ambusher` « Embusqué ». |
| [`053`](../053-world-events/spec.md) | Hordes never intercepted nor ambushed; misted movements not targetable but caught by ambushes; storm and mist multipliers on redirected legs and interceptor candidates; caravan movements may be halted, redirected and intercepted. |
| [`056`](../056-guilds/spec.md) | Guild deliveries cannot be halted or redirected; other job movements can (the job waits); a wiped delivery fails its job with the usual strike (« avertissement »), failure report and radio line, as a missed deadline; Ombre-only movements hidden from interception below Détection 5 and from ambushes below the ambusher's Détection 5; Caravane blindée rule applies to redirections. |
| [`058`](../058-smarter-ai-players/spec.md) / [`016`](../016-system-controlled-players/spec.md) | AI policy of §12.1: `intercept` reaction in « React to attacks » (order hold → intercept → reinforce → evacuate → accept, persona margin, defense floor); new `ambush` goal (1 post per AI on a recent attacker's approach route, persona priority and troop share, hourly); `redirect` home of a losing attack or of an army needed for defense; `post_return` of leftover posts; new step kinds, snapshot fields (incoming paths, own posts, own attacks in flight), memory (`approach_routes`, `intercept_attempts`, `last_ambush_check_at`) and persona weights; AI movements can be intercepted and ambushed, AI-versus-AI included; hordes excluded both ways. |
| [`061`](../061-resource-routes/spec.md) | Halted or redirected trips leave the route (pause `convoy_diverted`, carriers removed); losses on the way remove carriers at once; a wiped trip pauses with the battle report. Both follow-ups resolved. |
| [`064`](../064-fog-and-reconnaissance/spec.md) | `reconnaissance` generalized into `field_post`; `reconnaissance:use-actions` removed; `/troop/reconnaissance/*` → `/troop/post/*`; « Reconnaissance » tab → « Sur le terrain »; `visibleStretches` uses `MovementTimeline`; sightings `stacks[].stance` with ambushes hidden below Détection 3 except on the viewer's or an ally's territory, where every foreign post is shown whatever its stance (Ombre-only posts still hidden below Détection 5); halts are vision sources (radius 1 with a scout, else 0). |
| [`065`](../065-territory/spec.md) | Entry times and the current cell use `MovementTimeline` (leg anchor); passages scheduled again on a redirected path; posts of any stance allowed on foreign territory (not settlements); a redirected `base` checks the ban. **New alert kind, the stationing alert**: a foreign post appearing on the owner's land (or land newly claimed under it) gives a `territory_post` report (`report_territory_post`), a `territory:post` event and a radio ALERTE with « Voir sur la carte », **whatever the owner's Détection** (unlike passages), allies and system owners excluded, grouped per post owner like passages; `recomputeTerritory` alerts for posts on newly claimed cells. |
| [`067`](../067-ui-consistency/spec.md) | « Halte » uses `ConfirmButton` with consequence lines; positions and meeting cells use the coordinate link. |
| [`044`](../044-world-map-revamp/spec.md) / [`057`](../057-game-shell/spec.md) | Selectable movement tokens (own: « Modifier » / « Halte »; foreign: « Intercepter »), post markers by stance, cell menu « Embuscade », radio lines. |
| `CONTEXT.md` | Vocabulary above. |

## Implementation notes

### What was built

- **Domain** (`core/troop/`): `movement/timeline.ts` (`MovementTimeline`: `costAt`, `entryAt`, `positionAt`, `remaining`, `indexAhead`, `delayedAt`, from the leg anchor `leg_started_at` / `leg_start_cost`); `movement/control.ts` (`MovementControlBlocker`: `exchange`, `in_battle`, `expedition_waiting`, `terraform`, `guild_delivery`, `not_owner`, `system`); `interception/` (meeting cell search, outcomes `target_lost` / `too_late` / `cell_taken` / `never_came`, `InterceptError`); `post/` constants (24 h stay, 30 s regroup, 5 min battle delay, Détection 3 for ambush sightings, 15 min / 20 grouping of stationing alerts) and the post errors `post:no-resume`, `post:intercept-pending`, `post:cargo-stranded`, `post:cell-not-free` (`post:use-actions` removed). Actions `intercept` and `ambush`, `BattleTargetKind.MOVEMENT`, report types `interception` and `territory_post`, counter `field_encounters_won` and public achievement `ambusher` « Embusqué » (5 / 25 / 100).
- **Commands**: `troop/movement/control.ts` (halt: post on the last free cell entered, garrison when that cell is an own settlement, slot handed over, route trip removed, finish job cancelled; redirect: same row and id, a new leg from the current cell after the regroup, finish job rescheduled), `movement/intercept.ts` and `finish/intercept.ts` (interception sent, then waiting as an `intercept` post), `finish/ambush.ts`, `troop/encounter.ts` (one battle per movement and post, the post side attacking, survivors delayed or wiped, cargo looted up to capacity and the rest left as wreckage, an `intercept` post turning `hold`), `troop/interception.ts` (misses and their report), `post/merge.ts`, `post/cell.ts`, `post/ensure.ts` and the post actions (« Reprendre », « Embuscade »), `territory/post-alert.ts` (stationing alerts, grouped per post owner, also for posts on newly claimed land). Movement timing everywhere (065 passages, 064 sightings, routes) goes through the timeline.
- **Ports and adapters**: `app/port/field.ts` (`FieldPort`: schedule and cancel encounters) with `adapter/field/engine.ts` and a neutral binding for specs; queue `field.encounter` (`adapter/job-queue/troop/encounter.ts`) beside `field-post.expire`; repository additions for movements, posts, battles, reports and territory.
- **HTTP and API client**: `POST /troop/movement/:movement_id/halt`, `POST /troop/movement/:movement_id/redirect`, `POST /troop/post/:post_id/resume`, `POST /troop/post/:post_id/ambush`; `target_movement_id` on `POST /troop/movement`; the estimate takes `movement_id` (redirection preview) or `target_movement_id` (interception) and returns `interception`, `intercept_error` and `regroup`; `controls`, `current`, `paused_until`, `leg_departure_at`, `leg_start_index` on movement reads; `kind` and `target_movement_id` on incoming movements; `stance` on sighted stacks; posts with `cargo`, `resume`, `combat_strategy`, `intercept`. Error responses may carry a `detail` (the control blocker).
- **Events**: `troop:movement-updated`, `field-post:updated`, `interception:updated`, `movement:incoming-withdrawn`, `territory:post`.
- **AI (§12.1)**: `core/player/system/goal/field.ts` (interception reaction, ambush goal on a recent attacker's approach route, redirection home, `post_return`), new step kinds, snapshot fields and memory in `ai-state.ts`, `planner.ts` and `execute.ts`.
- **Web**: `movement/control/` (« Halte » with its consequence lines, « Modifier », the paused line), `movement/post/` (the « Sur le terrain » tab: « Reconnaissances » then « Haltes et embuscades », with « Reprendre », « Rentrer », « Prolonger », « Envoyer… », « Embuscade » and its strategy), the wizard's redirection, post-origin, interception and ambush modes, « Ordres » column, interception lines in « Entrants », map post markers by stance, selectable foreign tokens with « Intercepter », the « Embuscade » cell menu item, the « Sur le terrain » legend, the stationing ALERTE and report, the interception report, and battle titles and encounter lines for field battles.

### Migration and boot step

- `00042_movement_control`: on a scratch copy of the alpha schema, up 109 to 116 ms and down 89 to 95 ms over repeated up / down / up runs; existing rows keep their meaning (movements in flight timed from `started_at`, every battle an `attack`). Down deletes this slice's reports, field battles, counter, achievement and backfill key, turns halts, ambushes and interceptions back into bare field stacks (their cargo is lost) and `intercept` / `ambush` movements into explores, then drops the new columns, tables and indexes and restores the full unique index on `battle.movement_id`. Troops are kept.
- `ensureFieldPosts` (`data_backfill` key `field_posts`): every human field stack without a post becomes a `halt` post (24 h, no resume order, no cargo), expiry scheduled. First run 21 ms for one post; second run is a no-op (2 ms). Settlement cells and system players' stacks are skipped.

### Deviations

- **Halt fallback**: when no free cell is found, the troops go home with `joined: 'garrison'`. An ambush post keeps its stance when its troops fall back to another cell.
- **Interception planning**: the guild speed multiplier is read for the target's destination. A released intercept post emits `arrived` on `field-post:updated`. The interceptor's owner's warning reuses `notifyIncomingAttack` with a null city. An AI interception may leave from an outpost.
- **Vision**: a closed post's vision snapshot uses radius 1 with a scout, else 0.
- **Routes**: the route pause for a diverted trip does not link a battle report id.
- **Encounter jobs**: an encounter job that runs late still resolves (no 5 s in-encounter reschedule); an early one is rescheduled to the entry time.
- **API client**: the new calls are `client.troop.haltMovement`, `redirectMovement`, `resumePost` and `setPostAmbush` (beside the existing `troop.*Post` calls) rather than `client.troop.movement.*` / `client.post.*`. `PostError` is an alias of the field post errors. Movement `path` is sliced from the leg anchor. The estimate gains `regroup` (seconds of regrouping in `duration`); a too-slow interception returns a zeroed estimate with `intercept_error: 'too_slow'`.
- **AI**: the `redirect` and `post_return` steps live under the defend goal; the interception simulation ignores terrain; the defense floor is approximated by military value × 1.2; `ambush_priority` is stored in `priorities[AMBUSH]`.
- **Web**: there is no separate post details panel (each row carries every order); « Rentrer » goes to the nearest location (no picker). The halt consequences omit the guild contract line (no data on the client), and rows say « dernière case atteinte » because only the details read the current cell. The details show the interception meeting cell, not its time (the movement carries no `meet_at`). The own-token « menu » is the existing drawer with « Halte » / « Modifier ». The cell menu offers « Embuscade » on any known empty field cell without checking free stacks; post actions from an own post's cell menu were not added. No ALERTE on ambush or interception from the battle report (`BattleFinished` carries no context). The location switcher lists reconnaissances only. The movements tab URL value is now `terrain` (was `reconnaissance`).
- **Web tsc**: two errors in `routes/city/$cityId/index.tsx` come from the tracked `routeTree.gen.ts` lacking the `/city/$cityId/base/` index route; neither file changed in this slice.

## Out of scope

- Intercepting or ambushing hordes, and hordes intercepting anyone.
- AI reactions to sightings, stationing alerts or passages, AI patrols, and AI avoidance of known ambushes when planning routes (058 follow-ups).
- Patrols, escorts that follow another movement, and automatic « intercept everything coming » orders.
- Meeting points between two cells, and battles mid-step.
- Merging two movements in the field into one, or splitting a movement without halting it.
- A warning before a post expires (as 064).
- Rewinding: a halt never sends troops back along their path beyond the free-cell rule of §3.2.

## Occupation, milice et révolte (slice 070)

Combat units heading to an occupied own place halt at the door as a `halt` post; tribute convoys are ordinary convoys for interception and ambush; « Reprendre » toward a place that became occupied re-validates as a liberation. See [`070`](../070-occupation/spec.md).

## Nuages mobiles (slice 071)

« Misted » (interception targets, `movement:incoming-withdrawn`, the storm and mist speed multiplier of a redirection) means inside the cloud at the instant of the check, the cloud standing where its drift has taken it. See [`071`](../071-drifting-weather/spec.md).

## Entretien des troupes (slice 077)

Field posts are En campagne. A post emptied by Desertion leaves its cargo as Wreckage and closes. See [`077`](../077-troop-upkeep/spec.md).

## Trouées (slice 076)

A mist's effects on targeting are lifted inside its open Trouées (through `isMisted`). See [`076`](../076-favourable-weather-and-seeding/spec.md).
