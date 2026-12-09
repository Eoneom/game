# Slice 053 — World events

**Status**: Implemented. See [Implementation notes](#implementation-notes).

**Index**: World events

## Summary

A **world event scheduler** and four kinds of **world events** that every player lives at the same time:

1. **Horde** — « Nuit des cendres »: for 24–48 h (36 h by default), the Liturgie des cendres sends **waves** of attacks at **every human city**, each wave sized to the city's own strength and growing wave after wave. Players hold with their garrison, their defenses and **alliance reinforcements**; every horde unit destroyed feeds a **personal score** and a **server-wide score** (« Cendres repoussées : 63 % ») whose tiers reward everyone who took part. Hordes reuse the system-player attack machinery: Harrow owns the movements, the regular combat engine ([`024`](../024-player-combat-pvp/spec.md) / [`029`](../029-city-defenses/spec.md) / [`033`](../033-alliances/spec.md)) resolves them, but a horde **never captures** a city.
2. **Environmental** — « Tempête radioactive » and « Brume »: a **region** of the map (an organic, lobed patch since the outline update below) where, for a few hours, production drops and movements slow down (storm), or incoming attacks are hidden and movements slow down (mist). Hooked into the existing production, movement-duration and detection code; drawn on the map ([`044`](../044-world-map-revamp/spec.md)).
3. **Opportunities** — « Caravane marchande » buying one resource for water at a **premium** (direct sale, outside the order book of [`035`](../035-faction-exchange/spec.md)); « Convoi écrasé », a **visible** stash in the [`048`](../048-battle-wreckage/spec.md) wreckage storage that the first players to arrive haul away with the [`048`](../048-battle-wreckage/spec.md) « Récupérer » movement; « Résurgence », a relic dig site surfacing [`050`](../050-relics/spec.md).
4. **Story** — authored events from [`051`](../051-lore-and-story-content/spec.md) that advance the shared lore, announced to everyone, and can start story quests ([`052`](../052-quests-and-achievements/spec.md)), spawn sites [`049`](../049-exploration-sites-events/spec.md) or trigger another world event. Besides time and server counters, a story event can be triggered by a **relic** power [`050`](../050-relics/spec.md) through `WorldEventService.triggerStory`.

Each event is **announced** ahead of time (shell banner, a system message in the global chat channel, reports where personal) and pushed over WebSocket. Operators can create, start, end or cancel events and pause the scheduler from the admin tools ([`021`](../021-admin-operator-tools/spec.md)).

Planning context: [`docs/richness-decisions.md`](../../docs/richness-decisions.md) (« World events »).

**Depends on**: [`005`](../005-world-grid-visibility/spec.md) (grid, terrain), [`010`](../010-troop-movement-combat/spec.md) / [`045`](../045-movements-revamp/spec.md) (movements, send wizard), [`012`](../012-communication-reports/spec.md) (reports), [`016`](../016-system-controlled-players/spec.md) / [`025`](../025-lawless-human-faction/spec.md) (Harrow, Liturgie des cendres troops, attack strategy choice), [`017`](../017-realtime-websocket/spec.md) (WebSocket), [`018`](../018-app-composition-jobs/spec.md) (jobs), [`021`](../021-admin-operator-tools/spec.md) (admin), [`022`](../022-timing-and-resources/spec.md) (`GAME_TIME_SCALE`), [`024`](../024-player-combat-pvp/spec.md) / [`029`](../029-city-defenses/spec.md) (combat, defenses, loot), [`028`](../028-command-center-shelter/spec.md) (movement cap, shelter), [`030`](../030-intelligence/spec.md) (detection, espionage), [`032`](../032-messaging/spec.md) (chat), [`033`](../033-alliances/spec.md) (reinforcements), [`034`](../034-rankings/spec.md) (military credit), [`035`](../035-faction-exchange/spec.md) (water, lots, carriers), [`041`](../041-app-shell-navigation/spec.md) / [`042`](../042-city-dashboard/spec.md) / [`044`](../044-world-map-revamp/spec.md) (shell, dashboard, map), [`052`](../052-quests-and-achievements/spec.md) (counters, claimable rewards). Uses [`048`](../048-battle-wreckage/spec.md) wreckage storage and « Récupérer » movement, [`049`](../049-exploration-sites-events/spec.md) sites, [`050`](../050-relics/spec.md) relic dig sites, [`051`](../051-lore-and-story-content/spec.md) story event content; horde battles feed [`054`](../054-player-profiles/spec.md)'s battle record like any battle.

**Implementation order** (the seven richness slices, one migration each in this order): [`048`](../048-battle-wreckage/spec.md) (`00024_battle_wreckage`) → [`054`](../054-player-profiles/spec.md) (`00025_player_profiles`) → [`052`](../052-quests-and-achievements/spec.md) (`00026_objectives`) → [`049`](../049-exploration-sites-events/spec.md) (`00027_exploration_sites`) → [`050`](../050-relics/spec.md) (`00028_relics`) → [`051`](../051-lore-and-story-content/spec.md) (content only, no migration) → **053** (`00029_world_events`). No hard dependency forces another order: every call from an earlier slice into a later one goes through a port bound to a no-op until the later slice ships. This slice comes **last**: it uses 048 (`visible` event wreckage, the « Récupérer » movement), 049 (`spawnSite`, `world_journal_entry`), 050 (`RelicWorldPort`), 051 (`STORY_EVENTS` and its `StoryEventDefinition` type), 052 (`reward` rows, counters, `startStoryQuest`) and 054 (battle record). It binds `WorldEventService` to the `WorldEventPort` that 048 (`onWreckageEmptied`) and 050 (`triggerStory`, `finish`) have called as a no-op until now. The `world_event_id` columns created earlier (048 `cell_wreckage`, 049 `site` and `world_journal_entry`, 052 `player_objective`) stay plain uuid columns without a foreign key.

## Decisions (locked)

| Topic | Decision |
| --- | --- |
| **Kinds** | `horde`, `environment`, `opportunity`, `story`. Codes: `ash_night`, `radioactive_storm`, `mist`, `merchant_caravan`, `crashed_convoy`, `relic_surfacing`, and the story codes of [`051`](../051-lore-and-story-content/spec.md). |
| **Scheduler** | Self-rescheduling `world-event.tick` job every 5 min (ensured at boot) plans the calendar and is the safety net; exact `world-event.transition` and `world-event.horde.wave` jobs fire on time. |
| **Lifecycle** | `scheduled` → `announced` → `active` → `finished`, or `cancelled` from any state before `finished`. |
| **Time** | Real time; intervals and durations divided by `gameTimeScale` ([`022`](../022-timing-and-resources/spec.md)) so fast dev servers get short events. Events start between 10:00 and 22:00 `Europe/Paris` (hordes at 18:00) when the scale is 1. |
| **Horde attacker** | Harrow (`the_ash_liturgy`, [`025`](../025-lawless-human-faction/spec.md)) owns the horde movements; troops are created for the movement, outside Harrow's economy, and vanish after the battle. |
| **Horde targets** | Every city of every human player, every wave. Outposts are spared. |
| **Horde scaling** | Horde power = `max(HORDE_MIN_POWER, city power) × wave factor`, wave factors 0.5 → 1.6. |
| **Horde outcome** | Never captures, never destroys more than the combat destroyed; may loot (shelter applies), and that loot vanishes with the horde (the one deliberate exception to [`048`](../048-battle-wreckage/spec.md)'s « loot is delivered or not taken »); hauls no wreckage. Survivors vanish. |
| **Horde score** | Personal = horde value destroyed (split like the [`034`](../034-rankings/spec.md) military credit) + held waves; server = share of all horde value destroyed; tiers at 40 / 60 / 80 %. |
| **Environment** | Region around a centre with a seeded radius (organic outline, see « Region outline »). Storm: production × 0.7, movement duration × 1.25. Mist: incoming attacks into it hidden, spy tier − 1, movement duration × 1.1. |
| **Caravan** | Direct sale for water at **1.5 ×** the faction's 7-day median price, through a new `caravan` movement (counts toward the movement cap and is checked, like any movement the player sends); first come, first served, per-player cap. The order book of [`035`](../035-faction-exchange/spec.md) keeps its "no system market maker" rule. |
| **Crashed convoy** | Visible stash in the [`048`](../048-battle-wreckage/spec.md) wreckage storage (`cell_wreckage` row with `visible = true` and `world_event_id`), shown live to every player who explored the cell, collected with the [`048`](../048-battle-wreckage/spec.md) « Récupérer » movement; leftovers vanish at the end. |
| **Movement cap** | The [`028`](../028-command-center-shelter/spec.md) rule, stated identically in every richness slice: every movement row of the player counts, except exchange convoys and their return trips ([`035`](../035-faction-exchange/spec.md)) and horde movements (this slice); a movement the player sends is checked at creation, and automatic return trips are counted but never checked. Here: `caravan` movements count and are checked, their return trips count and are never checked; horde movements are excluded from Harrow's count and never checked. |
| **Rewards** | Delivered as `reward` rows of [`052`](../052-quests-and-achievements/spec.md), claimed in « Objectifs » (14 days). |
| **Announcements** | Shell banner, global chat **system message**, `world_event` reports when personal, WebSocket events. |
| **Admin** | Create (any code, time, region, parameters), start now, end now, cancel, pause the scheduler. |
| **System players** | Never targeted, never scored or rewarded; environmental effects apply to every location (it is the world). |

## Lifecycle and scheduler

### States

| State | Entered when | Effects |
| --- | --- | --- |
| `scheduled` | Row created (scheduler or admin) | Invisible to players. |
| `announced` | `announce_at` | Banner, chat message, `world-event:updated`. Region / point visible except for `crashed_convoy` (point revealed at start) and `relic_surfacing` (point revealed at start). |
| `active` | `starts_at` | Kind hook `onStart` (modifiers loaded, caravan opened, stash placed, story effects applied, first horde wave scheduled). |
| `finished` | `ends_at`, or the kind ends early (convoy emptied: `onWreckageEmptied`; relic dug: `finish` from 050) | Kind hook `onFinish` (scores, rewards, reports, stash removed with `cell_wreckage.deleteByWorldEvent`, surfacing site removed with `RelicWorldPort.endSurfacing`, modifiers dropped). |
| `cancelled` | Admin | Kind hook `onCancel` (pending horde movements deleted and their finish jobs cancelled; convoy stash and surfacing site removed as on finish; no reward; chat « Événement annulé »). |

Transitions are conditional updates (`WHERE status = <from>`), so a transition job and the tick never apply a hook twice.

### Jobs ([`018`](../018-app-composition-jobs/spec.md))

| Queue | Policy | Worker | Schedule |
| --- | --- | --- | --- |
| `world-event.tick` | stately, `singletonKey` `global` | `tickWorldEvents` | Self-rescheduling every `WORLD_EVENT_TICK_INTERVAL_MS` (5 min); `ensureWorldEventTickScheduled` at boot (`index.ts`, after `ensureSystemPlayers`). Applies overdue transitions, then plans. |
| `world-event.transition` | default, `singletonKey` `<event_id>:<to>` | `transitionWorldEvent` | One job per future transition, scheduled when the row is created or retimed. |
| `world-event.horde.wave` | stately, `singletonKey` `<event_id>:<wave>` | `spawnHordeWave` | At each wave's spawn time (below). |

### Calendar rules

Intervals are measured from the previous event of the same code (`max(starts_at)`), or from `world_event_settings.anchor_at` (first boot of this slice) when there is none. Jitter is deterministic: seeded by `hash(code + previous starts_at)`.

| Code | Interval | Duration | Announcement lead | First one after anchor |
| --- | --- | --- | --- | --- |
| `ash_night` | 14 d ± 2 d | 36 h (allowed 24–48 h, multiple of 6 h) | 48 h | 10 d |
| `radioactive_storm` | 4 d ± 1 d | 12 h (6–24 h) | 2 h | 2 d |
| `mist` | 4 d ± 1 d | 8 h (6–16 h) | 1 h | 3 d |
| `merchant_caravan` | 3.5 d ± 1 d | 12 h | 1 h | 2 d |
| `crashed_convoy` | 2.5 d ± 1 d | until emptied, max 24 h | 0 (announced at start, location included: a race) | 1 d |
| `relic_surfacing` | ≥ 7 d apart; checked once a day, 30 % chance, only when [`050`](../050-relics/spec.md) offers a candidate | until dug, max 72 h | 6 h (location revealed at start) | 14 d |
| story [`051`](../051-lore-and-story-content/spec.md) | per its trigger (below) | instant, or as its effects say | 0–1 h per definition | — |

### Overlap rules

| Rule | Detail |
| --- | --- |
| One horde | At most one `ash_night` announced or active; the next is at least 5 days after the previous end. |
| Horde priority | While a horde is announced or active, no environmental or opportunity event **starts**: the planner pushes them to after the horde's end. Story events still run. |
| Concurrency | At most 2 environmental events, 1 caravan, 2 convoys, 1 relic surfacing at a time; at most 4 non-story events active in total. |
| Regions | Two regions never overlap while both are shown: Euclidean distance between centres > `(r1 + r2) × REGION_EXTENT_FACTOR` (the farthest an outline reaches). Since slice 071 the test runs along both tracks (`tracksOverlap`, plus each sway amplitude), from `announce_at` to `ends_at`; two static regions reduce to the distance test. |
| Quiet hours | With `gameTimeScale = 1`, `starts_at` is moved into 10:00–22:00 `Europe/Paris` (hordes: 18:00). Ignored for admin events and other scales. |
| Paused | `world_event_settings.scheduler_enabled = false` stops planning; already planned events still run (admin can cancel them). Env `WORLD_EVENT_SCHEDULER_ENABLED=false` forces the pause at boot (tests, dev). |

## 1. Horde — « Nuit des cendres »

### Timeline (36 h default)

| Item | Rule |
| --- | --- |
| Waves | `wave_count = duration / 6 h` (36 h → 6 waves). Wave `k` (0-based) at `wave_at_k = starts_at + k × 6 h`. |
| Spawn | Wave movements are created at `wave_at_k − HORDE_WARNING_LEAD` (**60 min**): they show as incoming attacks for an hour, giving allies time to reinforce. |
| Arrival | Each movement arrives at `wave_at_k + stagger`, `stagger` uniform in [0, 20 min] per city, seeded by `hash(event_id + wave + city_id)`; spreads combat load and gives late reinforcements a chance. |
| End | `ends_at = starts_at + duration`; the last wave arrives at `+30 h`, leaving ≥ 5 h for its battles before scoring. |

### City power and horde size

Computed at spawn, per targeted city, with the attack and life contributions of `IntelService.estimateStrength` ([`030`](../030-intelligence/spec.md) / [`044`](../044-world-map-revamp/spec.md)) and the regular troop and defense characteristics:

```
stationed_power(city) = Σ (attack + life) of the owner's combat troops on the city cell (not in movement)
                      + Σ (attack + life) of reinforcements on the cell (033)
                      + Σ (attack + life) of the city's defenses (029)
empire_share(city)    = Σ (attack + life) of every combat troop the owner has (stationed, moving, reinforcing)
                        / number of cities the owner has
city_power            = max(stationed_power, empire_share)
horde_power           = max(HORDE_MIN_POWER, city_power) × HORDE_WAVE_FACTORS[k] × difficulty
```

- `HORDE_MIN_POWER` = **300**; `HORDE_WAVE_FACTORS` = **[0.5, 0.7, 0.9, 1.1, 1.3, 1.6]** (24 h → first 4, 48 h → 8 values: … 1.6, 1.8, 2.0); `difficulty` = event parameter, default **1.0** (admin 0.25–3).
- `empire_share` stops a player from emptying a city right before the spawn to face a tiny horde, then bringing the army back.

Composition (Liturgie des cendres combat units, [`025`](../025-lawless-human-faction/spec.md)):

| Unit | Share of `horde_power` | Count |
| --- | --- | --- |
| `penitent_horde` | 35 % | `max(1, round(share / (attack + life)))` |
| `hemorrhage_cultist` | 25 % | same |
| `wraith_lancer` | 20 % | same |
| `cinder_titan` | 20 % | same |
| `bone_cart` (loot) | — | `ceil(0.2 × lootable_total / transport_capacity)`, where `lootable_total` is the city's unsheltered lootable stock ([`028`](../028-command-center-shelter/spec.md)) at spawn; 0 when nothing is lootable |

Strategy: the composition-based choice of the system attack policy ([`016`](../016-system-controlled-players/spec.md) « Attack »: `opening_strike` vs war machines, `balanced` vs disruptors, else `hold_the_line`), against the city's stationed defenders at spawn.

### Spawning a wave (`spawnHordeWave`)

1. Load every city owned by a human player (cities founded since the last wave included).
2. Per batch of 50 cities, one transaction: compute power and composition; pick an **origin** cell at Manhattan distance 6–10 from the city (passable terrain, no settlement, seeded); create a `movement` row (`action` `attack`, `player_id` Harrow, `world_event_id`, `combat_strategy`) and its `troop` rows; schedule `troop.movement.finish` at the arrival time (duration override, not speed-based: `TroopService.createMovement` gains an optional `arrive_at`); emit `movement:incoming` with the regular [`030`](../030-intelligence/spec.md) rules.
3. Store per-wave totals in `state_json.waves[k]` (`cities`, `horde_value_sent`), emit `world-event:horde-wave` and post the chat message.

Harrow's AI is untouched by these rows:

| Area | Rule |
| --- | --- |
| Movement cap ([`028`](../028-command-center-shelter/spec.md)) | `movement.countByPlayer` excludes `world_event_id IS NOT NULL` (next to the existing exchange exclusion); horde movements are never counted nor blocked by Harrow's cap. Only horde movements set `movement.world_event_id`: caravan movements do not (they count toward the sender's cap). |
| AI snapshot ([`016`](../016-system-controlled-players/spec.md)) | `collectSystemEmpireSnapshot` ignores movements (and their troops) with a `world_event_id`. |
| Movement list | Harrow never sees them (system players have no UI); admin observability shows the count per wave. |

### Battle outcome (changes to `applyBattleOutcomes`)

The battle itself is the regular one: garrison, reinforcements, defenses, strategies, rounds ([`024`](../024-player-combat-pvp/spec.md), [`029`](../029-city-defenses/spec.md), [`033`](../033-alliances/spec.md)). `battle.world_event_id` is copied from the movement. When it is set:

| Outcome | Regular rule | Horde rule |
| --- | --- | --- |
| Attacker (horde) wins | City captured, no loot (the stock changes hands, [`048`](../048-battle-wreckage/spec.md)), carriers haul wreckage into the captured city, attackers stationed on the cell | **No capture.** Defenses lose only what the combat destroyed (the defender-held branch, without mycelium regrowth since the defender did not hold); `destroyed_defender_stacks` is empty, so the military credit, the [`054`](../054-player-profiles/spec.md) battle record and the [`048`](../048-battle-wreckage/spec.md) wreckage count combat losses only. The defender's troops are lost as the battle decided. Loot: the bone carts take the [`028`](../028-command-center-shelter/spec.md) city loot (shelter applies), removed from the stock and **credited to no one**, the one deliberate exception to [`048`](../048-battle-wreckage/spec.md)'s « loot is delivered or not taken » rule. **No wreckage haul**: the battle's wreckage stays on the city's cell. **Horde survivors and loot vanish** (troops deleted, no stationing, no return trip). |
| Defender wins / draw | Attackers retreat to the origin cell | **Horde survivors vanish.** Defenses as usual (regrowth applies). |
| Reports | Attacker, defender, reinforcement reports | Defender and reinforcement reports only, tagged « Nuit des cendres — vague k/n »; no Harrow report. |
| Military credit ([`034`](../034-rankings/spec.md)) | Credited | Credited as usual (battles against system players count). |
| Battle record ([`054`](../054-player-profiles/spec.md)) and counters ([`052`](../052-quests-and-achievements/spec.md)) | [`054`](../054-player-profiles/spec.md) `recordBattleStats`, then 052 `ObjectiveRecorder.notify` | Same (a horde battle is a battle against a system player: the host gets `defenses_held` or `defenses_lost`, reinforcement owners too), plus the 052 counter `horde_waves_repelled` (`ObjectiveRecorder.count`) for the host on defender win or draw, in the same transaction. |
| Exchange orders ([`035`](../035-faction-exchange/spec.md)) | Cancelled on capture | Untouched (no capture). |

### Score

Updated in the outcome transaction (`world_event_participant` upsert):

| Score | Rule |
| --- | --- |
| Horde value destroyed | Resource value of horde losses (same value function as [`034`](../034-rankings/spec.md)), split between the host and reinforcement owners with the `militaryCredits` shares. |
| Personal score | `floor(horde value destroyed / 100)` + **25** per wave held (defender win or draw) in one of the player's cities. |
| Alliance score | Sum of members' personal scores (display only). |
| Server ratio | `Σ horde value destroyed / Σ horde value sent` over the event so far; `world-event:score-updated` broadcast at most every 30 s. |
| Tier | 0 below 40 %, **1** (« Bronze ») ≥ 40 %, **2** (« Argent ») ≥ 60 %, **3** (« Or ») ≥ 80 %. |

A **participant** is a human player who had at least one horde battle in one of their cities or as a reinforcement owner. A player counts `world_events_participated` once per event ([`052`](../052-quests-and-achievements/spec.md)), when their `world_event_participant` row is first created: first horde battle, or first caravan sale.

### Rewards (on finish)

Production shares use the base hourly production of all the player's cities and outposts, as for [`052`](../052-quests-and-achievements/spec.md) task rewards (event modifiers ignored).

| Reward | Who | Amount |
| --- | --- | --- |
| Server tier 1 / 2 / 3 | Every participant | 2 h / 4 h / 8 h of production; tier 3 adds 200 water |
| Top 10 personal score | Ranks 1–10 among participants | + 4 h of production and 500 water; rank 1: + 8 h and 1 000 water |

Each reward is a `player_objective` row (`kind = 'reward'`, `code = 'ash_night'`, `world_event_id`, `status = 'completed'`, `expires_at = +14 days`) claimed in « Objectifs » ([`052`](../052-quests-and-achievements/spec.md)). Each participant also gets a `world_event` report: waves held / lost, personal score and rank, alliance rank, server ratio and tier, rewards.

## 2. Environmental events

### Region

- `center` + `radius` (seeded; admin may choose its own), clipped to the world. The cells covered are those inside the region's organic outline (« Region outline » below).
- Centre chosen among cells with at least **3 human settlements** within the radius, preferring regions without an active event nearby (so it matters and spreads over time).
- Drifts along a track (slice 071): the stored centre is the start centre, the cloud moves from `starts_at` with a seeded heading and speed, and every effect below applies to the cells it covers at the instant read. Rows without a drift (planned before slice 071, or admin speed 0) stay static. See [`071`](../071-drifting-weather/spec.md).

### Effects

| Code | FR | Effect | Hook |
| --- | --- | --- | --- |
| `radioactive_storm` | « Tempête radioactive » | Production of every city and outpost inside × **0.7** (all four resources). | `AppService.getCityEarningsBySecond` / `getOutpostEarningsBySecond` multiply by `WorldEventService.getProductionMultiplier(coordinates, at)`; the production breakdown ([`041`](../041-app-shell-navigation/spec.md) resource panel) gains a line `world_event` « Tempête radioactive −30 % ». |
| `radioactive_storm` | | Movements created with origin **or** destination inside: duration × **1.25**. | `createTroopMovement` / rebase pass `duration_multiplier` to `TroopService.getMovementDuration`; fixed at creation like the other speed modifiers. Returns of those movements too (their origin is inside). |
| `mist` | « Brume » | Attack and spy movements whose destination is inside are **hidden** from the target: no `movement:incoming`, not listed by `GET /troop/movement/incoming`, not drawn on the map, until they arrive (as if the target's Détection were 0). | `app/query/troop/movement/incoming.ts` and the `movement:incoming` emission in `create.ts` check `WorldEventService.isMisted(destination, at)` (evaluated at read time, so leaving the mist re-reveals the movement). |
| `mist` | | Spy missions into the region: report tier − 1 ([`030`](../030-intelligence/spec.md) espionage − detection gap). | `sagaFinishSpy`. |
| `mist` | | Movements created with origin or destination inside: duration × **1.1**. | Same as the storm. |
| `mist` | | Map markers inside the region that are not the viewer's or allies': name, owner and `[TAG]` replaced by « Inconnu » (relation colour kept). | `GET /world/markers` ([`044`](../044-world-map-revamp/spec.md)). |

- Effects are read from an in-memory `WorldEventModifierCache` (active environmental events with their regions), reloaded on each transition and at boot, so the 5 s gather pulse stays cheap.
- System players' locations are affected too.
- A `world_event` report goes to each human player with a city or outpost on the track (slice 071: every settlement the cloud will pass over, each with its time window; inside the region at start for a static one): « Une tempête radioactive dérive vers le nord-est et passera sur vos emplacements : Ville (12, 40) de 14:20 à 19:05 ; … » (static: « Une tempête radioactive s'abat sur vos emplacements : … »).

## 3. Opportunities

### « Caravane marchande » (`merchant_caravan`)

| Item | Rule |
| --- | --- |
| Place | One empty land cell (no settlement, not a lake), chosen to maximise human cities within 20 cells; shown on the map from the announcement. |
| Resource | One of plastic, mushroom, plasma (seeded); event parameter for admin events. |
| Price | Per faction: `ceil(1.5 × median(exchange_trade.price))` for that faction and resource over the last 7 days ([`035`](../035-faction-exchange/spec.md)); fallback when fewer than 5 trades: plastic 10, mushroom 10, plasma 6 water per lot. Fixed at announcement, stored in `params_json.prices`. |
| Lots | Same lot sizes as the exchange (100 plastic, 100 mushroom, 1 plasma). |
| Demand | `total_lots = min(3 000, 30 × active human players)` (active = `auth.last_action_at` within 7 days); per-player cap `max(10, 10 % of total_lots)`. Shared by every faction, first come first served. |
| Sending | New `MovementAction.CARAVAN` (`caravan`, FR « Vendre à la caravane »): `POST /troop/movement` from a city, destination = caravan cell, carriers only, cargo = whole lots of the demanded resource. Validation: active caravan at the destination (`world-event:caravan-not-here`), resource matches (`world-event:caravan-wrong-resource`), carriers and capacity as for a transport. **Counts toward the movement cap and is checked** (player's own movement); the movement does not set `world_event_id` (the event is found by destination at arrival). |
| Sale on arrival | One transaction locking the event row: `sold = min(carried_lots, remaining_lots, player_cap_remaining)`; water `sold × price` loaded on the carriers; the return trip (`is_return`, counted, never checked) brings the water and unsold goods home. Arrival after the caravan left (or sold out): nothing sold, everything returns. |
| Reports | New report type `caravan` to the seller: lots sold, price, water earned, unsold returned. |
| Counters | `caravan_sales` (+1 per sale), `water_earned` (+ water), `world_events_participated` on the first sale of the event ([`052`](../052-quests-and-achievements/spec.md)). |
| End | At `ends_at`; demand left is lost. |

### « Convoi écrasé » (`crashed_convoy`)

| Item | Rule |
| --- | --- |
| Place | One empty land cell, seeded, not within 3 cells of a settlement, **without** a `cell_wreckage` row. |
| Stash | Per resource: `round(median base hourly production of active human players × 6)` for plastic, mushroom, plasma (no water); stored with [`048`](../048-battle-wreckage/spec.md)'s `cell_wreckage.createVisible({ cell_id, world_event_id, amounts })`: a row with `visible = true` and this `world_event_id`. Unlike battle wreckage, it is shown on the [`048`](../048-battle-wreckage/spec.md) wreckage layer to **every player who explored the cell**, with live amounts, without a spy report, exploration record or knowledge record. The point itself is public on this slice's « Événements » layer. |
| Collection | The [`048`](../048-battle-wreckage/spec.md) « Récupérer » movement, unchanged: the cell must be explored by the sender (`wreckage:cell-not-explored` otherwise, so the convoy card and the cell menu offer « Explorer » first on an unexplored cell); each arrival takes what its carriers' free capacity allows, first come first served. A battle on that cell adds its wreckage to the same visible row. |
| End | When the stash is empty ([`048`](../048-battle-wreckage/spec.md) calls `WorldEventPort.onWreckageEmptied({ world_event_id, at })`, bound to `WorldEventService.onWreckageEmptied`, which finishes the event) or at `ends_at`; the remaining row is **deleted** with `cell_wreckage.deleteByWorldEvent`, together with the cell's knowledge records (it does not linger like battle wreckage). |

### « Résurgence » (`relic_surfacing`, 050)

| Item | Rule |
| --- | --- |
| Candidate | Daily check: `RelicWorldPort.pickSurfacingCandidate()` [`050`](../050-relics/spec.md) returns a relic obtainable by digging with a free copy, or `null` (then nothing is planned). |
| Start | `RelicWorldPort.surfaceSite({ relic_code, cell, world_event_id })` creates the dig site with [`050`](../050-relics/spec.md)'s rules; 053 picks the cell (empty land, seeded) unless [`050`](../050-relics/spec.md) imposes one. |
| Map | Marker « Résurgence » from the start (announcement gives the time only). |
| End | [`050`](../050-relics/spec.md) calls `WorldEventService.finish({ world_event_id, at })` (through `WorldEventPort.finish`) when the relic is dug, or at `ends_at` (72 h) / on cancel this slice calls `RelicWorldPort.endSurfacing({ world_event_id })`, which deletes the site (the copy stays `unclaimed`). The marker disappears. |

## 4. Story events [`051`](../051-lore-and-story-content/spec.md)

### Definition (authored in 051)

```ts
export interface StoryEventDefinition {
  code: string                         // unique, e.g. 'story_first_signal'
  trigger:
    | { kind: 'after_days'; days: number }                          // since world_event_settings.anchor_at
    | { kind: 'server_counter'; counter: CounterCode; total: number } // Σ player_counter over human players (052)
    | { kind: 'after_event'; code: string; delay_hours: number }    // after another story or world event finished
    | { kind: 'relic'; relic_code: RelicCode; power_id: string }    // fired by WorldEventService.triggerStory (050), never by the tick
    | { kind: 'manual' }                                            // admin only
  announcement_lead_hours: 0 | 1
  effects: StoryEventEffect[]
}

export type StoryEventEffect =
  | { kind: 'start_story_quest_for_all'; quest_code: string }       // 052 startStoryQuest for every human player
  | { kind: 'spawn_sites'; site_type: SiteTypeCode; count: number; region?: { center: Coordinates; radius: number } } // 049 spawnSite({ type: site_type, count, region })
  | { kind: 'start_world_event'; code: WorldEventCode; delay_hours: number; params?: Record<string, unknown> }
  | { kind: 'unlock_journal_entry'; entry_code: string }            // 049 shared entry visible to all
```

- The type lives in `core/world-event/type/story-event.ts` (declared with [`051`](../051-lore-and-story-content/spec.md), which comes first in the build order). [`051`](../051-lore-and-story-content/spec.md) exports `STORY_EVENTS` from `#content/world-events/story`; validated at boot (unique codes, known counters, known world event codes, known site types, `relic` triggers naming an existing relic and one of its powers, no `after_event` cycle).
- Each story event fires **once per world** (unique index on `code` for `kind = 'story'`). The tick checks `after_days`, `server_counter` and `after_event` triggers; `server_counter` is a single `SUM` query per distinct counter over 052's `player_counter` (battle counts live in [`054`](../054-player-profiles/spec.md)'s record and are not available as triggers).
- `relic` triggers are fired only by `WorldEventService.triggerStory` (below), never by the tick.
- Effects run in `onStart`; text (title, body) is looked up by `code` in [`051`](../051-lore-and-story-content/spec.md)'s French text file `#content/world-events/story-texts` on the server and sent in `WorldEventView.story`.
- Announcement: banner, chat system message (title + first sentence), and a `world_event` report with the full text to **every human player**. The text stays readable in « Chroniques » (events page).

### Entry points for other slices (`WorldEventService`)

`WorldEventService` (`app/service/world-event.ts`) implements the `WorldEventPort` (`app/port/world-event.ts`) created by [`048`](../048-battle-wreckage/spec.md) and extended by [`050`](../050-relics/spec.md), which those slices call through a no-op adapter until this slice ships.

| Method | Called by | Rule |
| --- | --- | --- |
| `triggerStory({ code, relic_code, power_id, at }) → { fired: boolean }` | [`050`](../050-relics/spec.md) relic power effect `trigger_world_event`, inside the transaction that fires the power | Looks up `code` in `STORY_EVENTS`; requires a `relic` trigger with the same `relic_code` and `power_id` (otherwise logs and returns `fired: false`). Inserts the `world_event` row (`kind = 'story'`, `source = 'story'`, `status = 'scheduled'`, `announce_at` = `at`, `starts_at` = `at` + `announcement_lead_hours`) with `ON CONFLICT DO NOTHING` on the story unique index, so it fires once per world (`fired: false` when it already fired); schedules the transition jobs after commit. |
| `finish({ world_event_id, at })` | [`050`](../050-relics/spec.md) « Résurgence » dig success, in the same transaction | `active` → `finished` (conditional update), runs `onFinish`. |
| `onWreckageEmptied({ world_event_id, at })` | [`048`](../048-battle-wreckage/spec.md) when a pickup or a battle haul deletes the visible row | Finishes the `crashed_convoy` event (as `finish`). |
| `getProductionMultiplier(coordinates, at)`, `isMisted(coordinates, at)` | Production, movement duration, incoming list, markers | Environment hooks (above). |

## Announcements

| Moment | Banner | Chat system message (global) | Report | WS |
| --- | --- | --- | --- | --- |
| Announced | Yes | « [Annonce] La Nuit des cendres tombera dans 48 h. » / « Une tempête radioactive approche de (42, 57). » | — | `world-event:updated` |
| Started | Yes | « La Nuit des cendres commence. Première vague à 18:00. » | Environment: players with a settlement on the track (slice 071; inside the region for a static one). Story: everyone. | `world-event:updated` |
| Horde wave spawned | Countdown to arrival | « Vague 3/6 : les hordes sont en marche (arrivées de 06:00 à 06:20). » | — | `world-event:horde-wave` |
| Finished | Hidden after 1 h | « Nuit des cendres terminée : 72 % des hordes repoussées (palier Argent). » / « La caravane est repartie. » | Horde: each participant. Caravan: each seller (per sale). | `world-event:updated` |
| Cancelled | Hidden | « Événement annulé : … » | — | `world-event:updated` |

Copy templates live in `core/world-event/announcement.ts` (French, server-side, like other generated system texts).

### Chat system messages ([`032`](../032-messaging/spec.md))

| Item | Change |
| --- | --- |
| Storage | `chat_message.author_id` becomes nullable; new column `kind` (`player` default, `system`). |
| Post | `postWorldEventAnnouncement({ body })` inserts a `system` message in `global` and emits `chat:message` to everyone; no rate limit, no block filter (`excluded_player_ids` empty). |
| Wire | `CommunicationChatMessage` gains `kind: 'player' \| 'system'`; `author` is `null` for system messages. |
| Moderation | System messages cannot be reported (`communication:report-invalid`) or blocked; the 30-day cleanup applies. |
| Web | Rendered with the label « Annonce », amber text, no author menu. |

## API

All routes require auth; shapes in `packages/api-client/src/endpoints/world-event/`.

```ts
export type WorldEventKind = 'horde' | 'environment' | 'opportunity' | 'story'
export type WorldEventCode =
  | 'ash_night' | 'radioactive_storm' | 'mist'
  | 'merchant_caravan' | 'crashed_convoy' | 'relic_surfacing'
  | `story_${string}`
export type WorldEventStatus = 'announced' | 'active' | 'finished' | 'cancelled'   // `scheduled` never leaves the server

export interface WorldEventView {
  id: string
  kind: WorldEventKind
  code: WorldEventCode
  status: WorldEventStatus
  announce_at: number
  starts_at: number
  ends_at: number
  finished_at: number | null
  region: { center: Coordinates; radius: number } | null       // environment
  point: Coordinates | null                                    // caravan, convoy, relic site (null until revealed)
  effects: {
    production_multiplier?: number
    movement_duration_multiplier?: number
    hides_incoming?: boolean
    espionage_penalty?: number
  } | null
  horde: {
    wave: number                  // waves already spawned
    wave_count: number
    next_wave_at: number | null
    destroyed_ratio: number       // 0–1
    tier: 0 | 1 | 2 | 3
  } | null
  caravan: {
    resource: ExchangeResource
    price: number                 // for the viewer's faction
    remaining_lots: number
    total_lots: number
    player_remaining_lots: number
  } | null
  convoy: { remaining: Partial<Resource> } | null
  story: { title: string; body: string } | null   // French text from (051)'s server content
}

// GET /world-event
export interface WorldEventListResponse {
  current: WorldEventView[]   // announced + active, ordered: horde, story, environment, opportunity
  recent: WorldEventView[]    // last 20 finished (story ones first-class: « Chroniques »)
}

// GET /world-event/:world_event_id/horde
export interface HordeDetailResponse {
  event_id: string
  my_cities: {
    city_id: string
    name: string
    coordinates: Coordinates
    /** Power the next wave would have if spawned now (0 when no wave left). */
    next_wave_power: number
    city_power: number
    waves: { wave: number; result: 'held' | 'lost' | 'pending' | null; report_id: string | null }[]
  }[]
  /** Alliance members' cities (033), to plan reinforcements. */
  alliance_cities: { player_name: string; city_id: string; name: string; coordinates: Coordinates; next_wave_power: number; city_power: number }[]
  me: { score: number; rank: number | null; waves_held: number; waves_lost: number }
  top: { rank: number; player_name: string; alliance_tag: string | null; score: number }[]  // top 10
  alliances: { rank: number; tag: string; name: string; score: number }[]                  // top 10
  server: { destroyed_ratio: number; tier: 0 | 1 | 2 | 3; horde_value_sent: number; horde_value_destroyed: number }
}
```

| Method | Path | Notes |
| --- | --- | --- |
| `GET` | `/world-event` | Public calendar (also feeds the map layer and the banner). |
| `GET` | `/world-event/:world_event_id` | One `WorldEventView`; `world-event:not-found`. |
| `GET` | `/world-event/:world_event_id/horde` | Horde only (`world-event:wrong-kind`). |
| `POST` | `/troop/movement` | Existing; new action `caravan` (validation above). |
| `GET` | `/troop/movement/incoming` | Each row gains `world_event_id: string \| null` (UI tag « Horde »). |
| `GET` | `/city/:city_id` (production breakdown) | Gains `world_event: { code, multiplier } \| null`. |

New errors (`core/world-event/error.ts`, French copy in `error-translations.ts`): `world-event:not-found`, `world-event:wrong-kind`, `world-event:not-active`, `world-event:caravan-not-here`, `world-event:caravan-wrong-resource`, `world-event:invalid-schedule` (admin), `world-event:overlap` (admin, region or concurrency rule).

## WebSocket

| `AppEvent` | WS `type` | Payload | Recipients |
| --- | --- | --- | --- |
| `WorldEventUpdated` | `world-event:updated` | `{ world_event_id, kind, code, status }` | Every connected human player (`sendToGamePlayers`, no filter). Web invalidates `GET /world-event` (+ map layer, banner). |
| `WorldEventHordeWave` | `world-event:horde-wave` | `{ world_event_id, wave, wave_count, arrive_from, arrive_to }` | Everyone. Web refreshes incoming attacks and the horde detail. |
| `WorldEventScoreUpdated` | `world-event:score-updated` | `{ world_event_id, destroyed_ratio, tier }` | Everyone, throttled in `ws.ts` to one send per 30 s per event (same pattern as `exchange:book-updated`). |
| existing `chat:message` | `chat:message` | `kind: 'system'` messages | Everyone. |
| existing `movement:incoming` | `movement:incoming` | horde movements per [`030`](../030-intelligence/spec.md) (not inside mist) | The target. |
| existing `battle:finished` | `battle:finished` | horde battles | Defender and reinforcement owners. |

Toasts (`modules/world-event/ws-listener.ts`): « Nuit des cendres : vague 3/6 en approche » (players with cities), « Nouvel événement : Caravane marchande en (48, 51) », « Palier Argent atteint : 60 % des hordes repoussées ».

## Web UI

### Shell banner (041)

`ui/world-event-banner/index.tsx`, a 32 px strip between the header and the app body, shown when `current` is non-empty; one line for the top-priority event, « +N » link when more.

| Event | Copy | Tone |
| --- | --- | --- |
| Horde announced | « Nuit des cendres dans 1 j 22 h — préparez vos défenses » | warning |
| Horde active | « Nuit des cendres — vague 3/6 dans 1:12:40 · Repoussées 63 % (Argent) » | danger |
| Environment | « Tempête radioactive sur (42, 57) — encore 5 h 10 » (+ « vos emplacements sont touchés » when relevant) | warning |
| Opportunity | « Caravane marchande en (48, 51) : achète le plastique 15 eau/lot — 7 h 02 » | info |
| Story | « Chroniques : <titre> » | info |

« Détails » → `/events`; « × » hides the current event for this browser (`localStorage`, try/catch), except an active horde. `role="status"`, countdown text updated every second without re-announcing (`aria-live="off"` on the timer).

### Left column (041)

New empire entry « Événements » → `/events`, after « Objectifs » ([`052`](../052-quests-and-achievements/spec.md)); a red dot (visually hidden « événement en cours ») when an event is active.

### Page `/events` (`routes/events.tsx`, `modules/world-event/page.tsx`)

| Section | Content |
| --- | --- |
| « En cours et à venir » | One card per `current` event: icon, FR name, status chip (« Annoncé », « En cours »), times, region / point with « Voir sur la carte » (`/city/$cityId/world/map?x&y&zoom=3&layers=events`), effects list. |
| Horde card (expanded) | Countdown to next wave; server ratio bar with tier marks at 40 / 60 / 80 %; « Mes villes » table (city, power, next wave power, results per wave as ✓ / ✗ links to reports); « Alliance » table (member cities, next wave power vs city power, « Renforcer » → send wizard action `reinforce`); personal score and rank; top 10 players and alliances. |
| Caravan card | Resource, price for my faction, remaining lots, my remaining cap, « Envoyer des transporteurs » → send wizard (`?x&y&action=caravan`). |
| Convoy card | Location, remaining stash, « Récupérer » → send wizard with the [`048`](../048-battle-wreckage/spec.md) action when the viewer explored the cell; otherwise « Explorer » → send wizard with `explore` (« Récupérer » requires an explored cell, [`048`](../048-battle-wreckage/spec.md)). |
| « Chroniques » | `recent` events, story ones with their full text (`story.title` / `story.body` from the API), horde results. |

### Map (044)

| Item | Change |
| --- | --- |
| Layer | New toggle « Événements » (`events` in the `layers` URL param), **on by default**. |
| Regions | Storm: hatched fill `danger` at 25 % + border; mist: flat grey fill at 35 %. Drawn under markers, in one Konva shape per region. Since slice 071: drawn where the cloud stands now (recomputed every 5 s, in its own Konva layer), with the track ahead (dashed line, arrowhead, a tick per game hour); dashed outline and the whole track while announced; the storm hatch and the mist veil drift slowly (at most 4 redraws per second, paused while hidden, off under reduced motion). |
| Points | Caravan, convoy, relic site icons (one shape each). |
| Hover card | Event name, effects, time left. |
| Cell menu | On the caravan cell: « Vendre à la caravane »; on the convoy cell: « Récupérer » ([`048`](../048-battle-wreckage/spec.md), offered once the cell is explored and the visible wreckage shows). |
| Minimap | Region outlines (where the cloud stands now, slice 071) with the remaining track as a thin line, and point dots. |
| Legend | Rows for the active layer items. |
| Movements | Incoming horde arrows tagged « Horde »; misted incoming attacks are absent (server-side). |

### Send wizard (045)

New action card « Vendre à la caravane » when the destination is an active caravan cell: carriers only; cargo step limited to the demanded resource in whole lots, capped by stock, carrier capacity and the player's remaining cap; summary shows « Recette estimée : N eau pure » (sale not guaranteed if others arrive first: « Premier arrivé, premier servi »).

### Dashboard (042) and header (041)

- « Attaques entrantes » row and header badge: horde attacks are labelled « Horde — vague k/n ».
- Production card: chip « Tempête −30 % » when the city is inside a storm region; the header resource panel's breakdown shows the `world_event` line.

### Reports (012) and chat (032)

- New report views `world_event` (horde summary table, environment notice, story text) and `caravan` (sale receipt).
- Chat system messages styled as above.

## Persistence

Migration `00029_world_events` (last in the implementation order, after `00028_relics`; 051 has no migration). It adds no foreign key to the `world_event_id` columns of earlier slices.

| Table / column | Columns | Indexes |
| --- | --- | --- |
| `world_event` | `id` uuid, `kind` text, `code` text, `status` text, `source` text (`scheduler` \| `admin` \| `story`), `announce_at`, `starts_at`, `ends_at`, `finished_at` null, `region_x` / `region_y` / `region_radius` int null, `point_x` / `point_y` int null, `params_json` jsonb (difficulty, resource, prices, demand…), `state_json` jsonb (waves, totals, remaining stash…), `created_by_player_id` null, `created_at` | `(status, starts_at)`; unique `(code)` where `kind = 'story'` |
| `world_event_participant` | `world_event_id` (FK cascade), `player_id` (FK cascade), `score` bigint, `horde_value_destroyed` bigint, `waves_held` int, `waves_lost` int, `lots_sold` int, `rewarded_at` null | PK `(world_event_id, player_id)`; `(world_event_id, score desc)` |
| `world_event_settings` | `id` = 1, `anchor_at`, `scheduler_enabled` boolean default true | — |
| `movement.world_event_id` | uuid null, FK `world_event` on delete set null | partial index where not null |
| `battle.world_event_id` | uuid null | — |
| `chat_message.author_id` | now nullable | — |
| `chat_message.kind` | text default `player` | — |
| `report_world_event` | `report_id` (FK cascade), `world_event_id`, `metadata_json` | PK `report_id` |
| `report_caravan` | `report_id`, `world_event_id`, `lots_sold`, `price`, `water`, `resource`, `unsold_lots` | PK `report_id` |

Enums: `MovementAction.CARAVAN = 'caravan'`; `ReportType.WORLD_EVENT = 'world_event'`, `ReportType.CARAVAN = 'caravan'`. Domain in `core/world-event/` (codes, calendar, region, horde sizing, scoring — pure and unit-tested), commands in `app/command/world-event/`, queries in `app/query/world-event/`.

## System players

| Area | Rule |
| --- | --- |
| Hordes | Owned by Harrow; exempt from its movement cap; invisible to its AI snapshot; no Harrow report. System cities are never targeted. |
| Environment | Applies to system locations too (production, movement duration). The AI does not plan around regions. |
| Opportunities | The AI never sends `caravan` or `collect` movements to events (no new planner category). |
| Scores, rewards, reports, banner | Humans only. |
| Missing Harrow | If no Liturgie des cendres system player exists, `ash_night` is not planned and an admin creation fails with `world-event:invalid-schedule`. |

## Admin tooling (021)

Admin middleware; page `/admin/world-events` linked from the admin home.

| Method | Path | Body / role |
| --- | --- | --- |
| `GET` | `/admin/world-event` | Every event including `scheduled`, with params, state and participant counts; scheduler status and next planned dates per code. |
| `POST` | `/admin/world-event` | `{ code, starts_at?: number, duration_minutes?: number, announce_lead_minutes?: number, region?: { center, radius }, point?: Coordinates, params?: { difficulty?, resource?, story_code? } }` — defaults from the calendar table; `starts_at` omitted = now + lead; lead 0 allowed. Validated against overlap rules (`world-event:overlap`) unless `force: true`. |
| `POST` | `/admin/world-event/:id/start-now` | `scheduled` / `announced` → `active` now. |
| `POST` | `/admin/world-event/:id/end-now` | `active` → `finished` now (rewards computed on current scores). |
| `POST` | `/admin/world-event/:id/cancel` | Any non-finished → `cancelled`. |
| `PUT` | `/admin/world-event/scheduler` | `{ enabled: boolean }`. |
| `GET` | `/admin/world-event/horde-preview?difficulty=` | Targeted cities, total and per-city horde power for wave 1 if a horde started now. |

The page shows the calendar (timeline of the next 30 days), the active events with live horde stats (wave, battles pending, ratio), and the forms above. French labels; actions confirm with a dialog.

## Testing

| Area | Cases |
| --- | --- |
| Calendar | Intervals from the previous event or the anchor; deterministic jitter; quiet hours at scale 1, ignored otherwise; `gameTimeScale` divides durations; horde blocks other starts; concurrency limits; non-overlapping regions; paused scheduler plans nothing but runs planned events. |
| Lifecycle | Transitions idempotent (job + tick); hooks run once; cancel deletes pending horde movements and cancels their jobs. |
| Horde sizing | `stationed_power` with garrison, reinforcements and defenses; `empire_share` floor; `HORDE_MIN_POWER`; wave factors and difficulty; composition counts; bone carts from lootable stock; strategy choice. |
| Horde spawn | Every human city targeted, system cities not; origin distance and passability; arrival = wave + stagger; Harrow's cap and snapshot unaffected; `movement:incoming` per detection. |
| Horde outcome | Attacker win: no capture, only combat-destroyed defenses removed, `destroyed_defender_stacks` empty, loot with shelter removed and credited to no one, no wreckage haul (wreckage stays on the cell), survivors and loot deleted, exchange orders untouched; defender win: survivors deleted; reports (no Harrow report, wave tag); military credit; [`054`](../054-player-profiles/spec.md) battle record; `horde_waves_repelled`. |
| Score and rewards | Split with reinforcements; ratio and tiers; top 10; `reward` rows in 052 with 14-day expiry; participant report; `world_events_participated` once. |
| Environment | Production × 0.7 inside, not outside; breakdown line; duration × 1.25 / 1.1 when origin or destination inside, fixed at creation; mist hides incoming (list and event) and reveals when it ends; spy tier − 1; markers anonymised for non-allies. Cache reload on transition. |
| Caravan | Price from 7-day median and fallback; demand and cap; wrong cell / resource rejected; counts toward the cap and checked, no `world_event_id` on the movement, return trip never checked; sale races (two arrivals, remaining demand); late arrival returns everything; water returned home; report and counters. |
| Convoy | Placed only on a cell without wreckage; visible row created in [`048`](../048-battle-wreckage/spec.md) storage; shown to explorers of the cell only; collection by [`048`](../048-battle-wreckage/spec.md) movement (explored cell required); early finish through `onWreckageEmptied`; row and knowledge records deleted at end and on cancel. |
| Relic | No candidate → nothing planned; surfacing calls the [`050`](../050-relics/spec.md) port; finish from [`050`](../050-relics/spec.md); `endSurfacing` at the end or on cancel. |
| Story | Boot validation (incl. `relic` triggers); `after_days`, `server_counter`, `after_event` triggers from the tick; `triggerStory` fires a `relic` story event once, refuses a mismatched relic or power, returns `fired: false` the second time; effects call 052 / 049 ports; report to every human; text served in `story`. |
| Chat | System message stored with null author and `kind = 'system'`; fan-out to everyone; cannot be reported or blocked. |
| WS | Payloads; score throttle. |
| Admin | Gate; create with defaults; overlap refusal and `force`; start / end / cancel; scheduler toggle; horde preview. |
| Web | Banner priority and dismissal; events page sections; map layer drawing and URL param; wizard caravan action; incoming « Horde » tag; storm chip. |

## Out of scope

- Growing regions; weather on individual cells. (Moving regions: slice 071.)
- Attacking horde origins or intercepting horde movements.
- Player- or alliance-triggered events, voting on events.
- Alliance rewards (alliance score is display only).
- More than one Liturgie des cendres system player.
- Local resources per region (kept for a later map rework).
- Push / e-mail notifications.

## Spec cross-links to update on implementation

| Spec | Update |
| --- | --- |
| [`010`](../010-troop-movement-combat/spec.md) / [`045`](../045-movements-revamp/spec.md) | `caravan` action; duration multiplier from regions; `arrive_at` override for horde movements. |
| [`012`](../012-communication-reports/spec.md) | Report types `world_event`, `caravan`. |
| [`016`](../016-system-controlled-players/spec.md) / [`025`](../025-lawless-human-faction/spec.md) | Harrow owns horde movements, cap and snapshot exemptions. |
| [`017`](../017-realtime-websocket/spec.md) | `world-event:*` events; incoming `world_event_id`. |
| [`018`](../018-app-composition-jobs/spec.md) | Three new queues; boot ensure. |
| [`021`](../021-admin-operator-tools/spec.md) | World event admin routes and page. |
| [`024`](../024-player-combat-pvp/spec.md) / [`029`](../029-city-defenses/spec.md) | Horde outcome branch. |
| [`028`](../028-command-center-shelter/spec.md) | Horde movements excluded from the cap count. |
| [`030`](../030-intelligence/spec.md) | Mist hides incoming attacks; spy tier penalty. |
| [`032`](../032-messaging/spec.md) | System chat messages. |
| [`035`](../035-faction-exchange/spec.md) | Caravan is a direct sale outside the book; uses its lots and median prices. |
| [`041`](../041-app-shell-navigation/spec.md) / [`042`](../042-city-dashboard/spec.md) / [`044`](../044-world-map-revamp/spec.md) | Banner, « Événements » entry, breakdown line, storm chip, map layer. |
| [`052`](../052-quests-and-achievements/spec.md) | `reward` rows; counters `horde_waves_repelled`, `world_events_participated`, `caravan_sales`. |
| [`048`](../048-battle-wreckage/spec.md) | Visible event wreckage (`visible`, `world_event_id`), `WorldEventService.onWreckageEmptied` bound to `WorldEventPort`, horde battles never haul and their loot vanishes. |
| [`049`](../049-exploration-sites-events/spec.md) | `spawn_sites` → `spawnSite`, `unlock_journal_entry` → `world_journal_entry`. |
| [`050`](../050-relics/spec.md) | `RelicWorldPort` (`pickSurfacingCandidate`, `surfaceSite`, `endSurfacing`); `WorldEventService.triggerStory` and `finish` bound to `WorldEventPort`. |
| [`051`](../051-lore-and-story-content/spec.md) | `STORY_EVENTS` and the `StoryEventDefinition` type (`relic` trigger kind). |
| [`054`](../054-player-profiles/spec.md) | Horde battles counted in the battle record, without capture. |
| `CONTEXT.md` | Vocabulary below. |

> **Since [`048`](../048-battle-wreckage/spec.md) (implemented)**: `cell_wreckage` has `visible` and `world_event_id` (no foreign key yet); `cell_wreckage.createVisible` and `deleteByWorldEvent` (one statement, also deletes the cell's knowledge records) exist, and `GET /world/wreckage` already returns visible rows live to players who explored the cell. Bind `WorldEventService.onWreckageEmptied` to `Factory.getWorldEventPort()` (today `NoopWorldEventPort`). Horde battles must skip the haul: `applyBattleOutcomes` resolves the hauler in `resolveHauler`.

> **Since [`054`](../054-player-profiles/spec.md) (implemented)**: horde battles go through `recordBattleStats` like any battle; pass `captured: false` and an empty `destroyed_defender_stacks` (`battleRecordDeltas`, `core/player/battle-record.ts`), and no loot (the horde's loot belongs to no one).

> **Since [`052`](../052-quests-and-achievements/spec.md) (implemented)**: count `horde_waves_repelled`, `world_events_participated`, `caravan_sales` (and `water_earned` for caravan water) with `Factory.getObjectiveRecorder().count`; world event rewards are `player_objective` rows of kind `reward` (`world_event_id`, `status = 'completed'`, `expires_at` = +14 days) that the claim and « Tout récupérer » already handle; `start_story_quest_for_all` calls `startStoryQuest`. `server_counter` triggers sum `player_counter` codes.

## Implementation notes

- **Domain** (`core/world-event/`): `constant/code.ts` (kinds, scheduled codes, statuses, sources; shared with the API client), `constant/rules.ts` (calendar table, horde, environment, caravan, convoy and reward numbers), `calendar.ts` (deterministic jitter, quiet hours in Europe/Paris, scaled durations, `planNextStart`, horde durations on 6 h steps), `region.ts` (Chebyshev regions, overlap, centre choice), `horde.ts` (city power, horde power and composition, bone carts, wave times, stagger, origin), `score.ts` (ratio, tiers, personal score, 034 value split, rewards), `announcement.ts` (French chat copy), `story.ts` (boot validation of `STORY_EVENTS`), `type/story-event.ts`, `type.ts`, `error.ts`. All pure and covered by `world-event.spec.ts`.
- **Persistence**: migration `00029_world_events` as specified; `report_world_event` and `report_caravan` hang off `report`. `WorldEventRepository` (`app/port/repository/world-event.ts`, `adapter/database/repository/world-event.ts`) holds the rows, the participants (additive upsert telling a first participation through `xmax = 0`), the settings row and the few cross-table reads the planner needs (human settlements, active players, `player_counter` sums, trade prices, placement cells, horde battle reports). Report rows go through `ReportRepository.createWorldEventReport` / `createCaravanReport`.
- **Lifecycle** (`app/command/world-event/lifecycle.ts`): `transitionWorldEvent` locks the row and applies a conditional transition, then the kind hooks (`horde.ts`, `environment.ts`, `opportunity.ts`, `story.ts`); a start that skips the announcement (lead 0, or a late tick) posts the start message only; an admin « start now » moves the window to now and reschedules the finish. `finishWorldEventEarly` serves `WorldEventPort.finish` and `onWreckageEmptied`. Transitions are scheduled after the commit (`shared.ts`), and every change reloads the modifier cache and emits `world-event:updated` after the commit.
- **Scheduler** (`plan.ts`, `tick.ts`): one upcoming row per code at a time, planned from the previous start of the code or the anchor (first boot of the migration); conflicts (horde priority, concurrency, taken regions) push the start after the blocking event, up to six times; « Résurgence » rolls once per scaled day (30 %) when slice 050 offers a candidate and keeps the relic in `state.relic_code`. Deviation: when no cell gathers 3 human settlements within the radius (a world of a handful of players), the region is centred on the best cell covering at least one, otherwise storms and mists would never happen on a small server. The tick applies overdue transitions (start then finish when both are late), plans, checks the story triggers (both skipped while paused), reloads the cache and reschedules itself.
- **Hordes**: waves are marked in `state.waves` before spawning, so a retried job never spawns twice; cities go by batches of 50, one transaction each, and the incoming notifications follow each batch. Arrival is `max(wave time, now + 60 min scaled) + stagger`, so a horde started now still gives its hour of warning. Harrow's movements carry `world_event_id`; troops are created for the movement and deleted by the outcome. Sizing lives in `app/query/world-event/horde-sizing.ts` (shared with the horde detail and the admin preview). The outcome branch is in `applyBattleOutcomes` (`horde_event_id`), the score in `recordHordeBattle` (same transaction; battles finishing after the end score nothing). `createBattleReports({ horde })` skips Harrow's report and tags the others. Rewards are one `reward` row per reward (`period_key` `<event id>:<n>`, see 052), worth game hours of production: the 052 hourly production divided by `GAME_TIME_SCALE`, like the event durations (identical at scale 1).
- **Environment**: `WorldEventService` (`app/service/world-event.ts`, `Factory.getWorldEventService()`, also returned by `getWorldEventPort()`) keeps the active regions in a `WorldEventModifierCache`; production (`AppService.getCityEarningsBySecond` / outposts, breakdown `world_event`), movement durations, incoming attacks, `movement:incoming`, spy tiers and markers read it. The commands it calls are loaded on first use (`adapter/world-event.ts`), so the factory does not pull the engine when it loads.
- **Opportunities**: caravan prices, demand and point are fixed at announcement (or at a direct start); the sale (`finish/caravan.ts`) locks the caravan row; the convoy stash is the median game-hour production of active players × 6 (floors of 500 / 500 / 50 so a new world gets a real stash); « Résurgence » asks slice 050 for the site and cancels itself without candidate or cell.
- **Story**: `fireStoryEvent` inserts with `ON CONFLICT DO NOTHING` on the story index; story events stay « En cours » for 12 h (scaled) so the banner shows them, their effects run once at the start (`state.story_applied`), and every human gets a `world_event` report with the full text. `start_world_event` builds the event with the calendar defaults and is skipped (logged) when it does not fit the overlap rules.
- **Chat**: `postWorldEventAnnouncement` (`app/command/communication/chat/post.ts`); `ChatMessageView.kind`, `author: null`; the history query keeps announcements whatever the viewer blocked (`author_id is null or not in …`).
- **API additions** beyond the spec shapes: `TroopIncomingMovement.horde_wave` (`{ wave, wave_count }`, for « Horde — vague k/n »), `WorldEventError.CARAVAN_CARRIERS_ONLY` and `INVALID_STORY_EVENTS`, `CommunicationError.REPORT_INVALID`, admin `AdminWorldEvent.pending_movement_count` / `destroyed_ratio`, `ReportBattleOutcome.world_event`. `CommunicationChatMessage.kind`, `TroopIncomingMovement.world_event_id` and `horde_wave` are optional on the wire type (older payloads).
- **Web**: `modules/world-event/{translations,hooks,ws-listener,page,map,caravan,fixtures}`, `ui/world-event-banner`, route `/events`, `map/layers/events.tsx`, `communication/report/world-event-details.tsx`, `admin/world-events/page.tsx` + route `/admin/world-events`; the nav entry, chat announcements, wizard action, incoming tags, production chip, breakdown line, cell menu, hover line, minimap and legend changes of the spec.
- **Tests**: server — `core/world-event/world-event.spec.ts`, `content/world-events/content.spec.ts` (051 §7–§8), `app/command/world-event/world-event.spec.ts` (lifecycle, overlap, cancel, waves, story triggers, caravan, convoy, « Résurgence », scheduler, chat; in-memory `app/test-support/world-event-world.ts`), `app/command/combat/apply-battle-outcomes-horde.spec.ts`, `adapter/database/repository/world-event.spec.ts` (migration and SQL); older specs updated for the new fields. Web — `world-event/{translations,page}.test`, caravan cases in `movement/send/actions.test.ts` and `map/cell-menu.test.ts`, `communication/report/world-event-details.test.tsx`, an announcement case in `chat/panel.test.tsx`, the « Événements » entry in `nav/menu/index.test.tsx`, the `events` layer in `map/overlays.test.ts`.
- **Exercised** on a scratch copy of the local database (`eoneom_053_check`, dropped afterwards), server on port 3100 with `GAME_TIME_SCALE=500`: `00029_world_events` applied; an admin « Nuit des cendres » started (wave 1 spawned for the one human city, Harrow movement with `world_event_id`, battle scored, no capture, no Harrow report, report tagged « vague 1/6 », chat messages), ended now (rank-1 reward row, participant report); a second one with the mist over the city (the incoming horde hidden while the mist lasted and shown with `horde_wave` once it lifted) and a third with tier « Or » (two reward rows); a storm over the city (production × 0.7 with the breakdown line, estimate × 1.25, notice report); a caravan sale (wrong resource, wrong cell and non-carriers refused; 15 lots sent, 10 sold at the player cap for 100 water, 5 returned, counters moved); a convoy collected until empty (event finished through `onWreckageEmptied`, row gone); a « Résurgence » (surfacing site for the Cœur de Souche, removed by « end now », copies still unclaimed); `story_emergency_broadcast` fired by the `fragments_found` counter and `story_first_ruins` by `after_days`, `story_resonance` by the Prisme's « Résonance » (world entries unlocked, sites spawned, chat and reports); the lore story quest `lore_before_01` started with the first fragment and `lore_before_02` opened on its claim; the scheduler planned the next horde, caravan and convoy. `down` then `up` of `00029` ran cleanly. The shared `eoneom` database was not migrated.
- **Wave glyphs** (fix, 2026-12-09): each « Mes villes » glyph is named after its result, report link or not: « Vague 2 tenue » (✓), « Vague 2 perdue » (✗), « Vague 3 en approche » (…), « Vague 4 à venir » (·); a link reads « Vague 1 : tenue, voir le rapport ». Labels in `WAVE_RESULT_LABELS` (`world-event/translations.ts`).

## Follow-ups

- **Visual pass**: the banner, events page, map layer, wizard action and admin page were checked through tests and the build only, not in a browser.
- **Calibration**: horde sizing, the 40 / 60 / 80 % tiers and the value « sent » (bone carts included) are first-pass; the ratio stays low when carts survive. Tune with the combat simulator and a real horde.
- **Rewards at `GAME_TIME_SCALE` ≠ 1**: world event rewards and the convoy stash use game-hour production (hourly production ÷ scale); slice 052 task rewards still use real-hour production, inflated by the scale on dev servers.
- **Multi-process**: the modifier cache lives in the process that runs the transitions; a second server process would only catch up at its next tick (5 min).
- **Story quests for all**: no story event of 051 uses `start_story_quest_for_all` yet; the effect is wired and tested through the engine only.
- **Admin calendar**: the « timeline of the next 30 days » is a list, not a drawn timeline.

## Vocabulary (in `CONTEXT.md`)

**World event**:
A dated happening the server runs for the whole world (horde, environmental, opportunity, story), announced ahead of time. Not to be confused with the internal domain events of the event bus.
_Avoid_: event (alone), season, incident

**Horde**:
A Liturgie des cendres attack force created by a world event for one wave against one human city; it never captures a city and vanishes after its battle.
_Avoid_: raid, army, invasion

**Wave**:
One round of a Horde world event: every human city is attacked once, at about the same time.
_Avoid_: round (a battle round is slice 024), assault

**Region**:
The area of the map affected by an environmental world event: an organic patch around a centre.
_Avoid_: zone, area, sector, territory

**Caravan**:
A world event that buys one resource for Water at a premium from any Player who brings it with carriers.
_Avoid_: merchant, market maker, shop

**Announcement**:
A system message posted by the server in the global Chat channel about a world event.
_Avoid_: broadcast, notification, alert

> **Since [`049`](../049-exploration-sites-events/spec.md) (implemented)**: `spawnSite({ type, count, region })` (`app/command/site/spawn.ts`) serves `spawn_sites`; the `world_journal_entry` table, `JournalRepository.unlockWorldEntry` and the « Chroniques du monde » arc of `GET /journal` (shown once an entry is unlocked, entries from `#content/exploration/fragments/world`) serve `unlock_journal_entry`; site events count `site_events_resolved` / `fragments_found` for the `server_counter` triggers.

> **Since [`050`](../050-relics/spec.md) (implemented)**: `WorldEventPort` (`app/port/world-event.ts`) has `triggerStory({ code, relic_code, power_id, at }) → { fired }` (called in the transaction of the relic power: « Résonance » → `story_resonance`, « Ce qui regarde en retour » → `story_gaze`) and `finish({ world_event_id, at })` (a won « Résurgence »), both logged no-ops in `NoopWorldEventPort` until 053 binds `WorldEventService`. `RelicWorldPort` (`app/port/relic-world.ts`, `Factory.getRelicWorldPort()`): `pickSurfacingCandidate()`, `surfaceSite({ relic_code, cell, world_event_id, expires_at, at })`, `endSurfacing({ world_event_id, at })`.

## World generation ([`055`](../055-world-generation/spec.md))

Environmental region radii are × 2.5 (13–20, admin 5–38) and a region centre is never a water cell. Horde origins are passable land; each wave movement stores its path (arrival stays fixed). Placement cells (`listCellsForPlacement`) carry the terrain; caravans and crashed convoys stand on passable land.

## Game shell ([`057`](../057-game-shell/spec.md))

The shell banner (`ui/world-event-banner`) is replaced by HUD badges of the active events (« Tempête radioactive · 3 h 12 », « Nuit des cendres · vague 3/6 », top two by `bannerPriority`, the full `bannerLine` on hover, a click opens Événements). Announcements, waves and tiers are radio messages (« MONDE », waves « ALERTE »). The « Événements » dock icon shows a dot while an event is active.

## Evidence index

| Area | Paths |
| --- | --- |
| Domain | `apps/server/src/core/world-event/{type,calendar,region,horde,score,announcement,story,error}.ts`, `core/world-event/constant/{code,rules}.ts`, `core/world-event/type/story-event.ts`, `core/world-event/world-event.spec.ts`; `core/troop/{service.ts,constant/movement-action.ts,movement/entity.ts}`, `core/combat/{entity/battle.ts,type/report-battle-metadata.ts}`, `core/intel/{type,service}.ts`, `core/communication/{error.ts,chat/entity.ts,value/report-type.ts}`, `core/events.ts` |
| Content (051 §7–§8) | `apps/server/src/content/world-events/{story,story-texts,content.spec}.ts`, `content/quests/{story,story-texts}.ts`, `content/exploration/fragments/world.ts` |
| Commands / queries | `apps/server/src/app/command/world-event/{shared,lifecycle,plan,tick,horde,environment,opportunity,story,admin}.ts`, `app/command/troop/movement/{create,shared}.ts`, `app/command/troop/movement/finish/{caravan,spy}.ts`, `app/saga/finish/{caravan,movement,attack}.ts`, `app/command/combat/apply-battle-outcomes.ts`, `app/command/communication/{chat/post,abuse-report/create,report/create-battle}.ts`, `app/command/wreckage/battle.ts`, `app/command/objective/production.ts`, `app/query/world-event/{view,overview,horde-sizing,admin}.ts`, `app/query/troop/movement/{incoming,estimate}.ts`, `app/query/communication/{chat/history,report/get}.ts`, `app/query/city/get.ts`, `app/service.ts`, `app/service/world-event.ts`, `app/event-bus.ts` |
| Ports and adapters | `apps/server/src/app/port/{world-event,job-queue}.ts`, `app/port/repository/{world-event,report,generic}.ts`, `adapter/world-event.ts`, `adapter/factory.ts`, `adapter/database/repository/{world-event,report,movement,battle,chat-message,index}.ts`, `adapter/job-queue/world-event/jobs.ts`, `adapter/job-queue/{index,job-queue,register-workers}.ts` |
| Persistence | `apps/server/src/adapter/database/migrations/00029_world_events.ts`, `adapter/database/types.ts` |
| Boot, HTTP, WS | `apps/server/src/index.ts`, `web/handler/world-event/index.ts`, `web/handler/admin/world-event/index.ts`, `web/handler/{world/markers,city/get,communication/report/get,troop/movement/incoming}.ts`, `web/router.ts`, `web/ws.ts` |
| API client | `packages/api-client/src/endpoints/world-event/{shared,index}.ts`, `endpoints/admin/{world-events,index}.ts`, `endpoints/{communication/chat/shared,communication/report/get,troop/movement/incoming,city/get,index}.ts`, `types/{report-world-event,report-battle}.ts`, `events.ts`, `index.ts` |
| Web | `apps/web/src/modules/world-event/*`, `ui/world-event-banner/index.tsx`, `routes/{events,admin/world-events}.tsx`, `modules/admin/{world-events/page,layout}.tsx`, `modules/map/{layers/events,page,search,toolbar,legend,minimap,cell-menu,hover-card,helper}.ts(x)`, `modules/movement/send/{actions,search,index,step-order,step-summary}.ts(x)`, `modules/movement/{translations,list/row,list/incoming-row}.ts(x)`, `modules/communication/{chat/panel,report/details,report/translations,report/world-event-details}.tsx`, `modules/location/dashboard/{incoming-alert,production-card}.tsx`, `ui/{production-breakdown-table,header/incoming/index,header/resources/panel,nav/menu/index}.tsx`, `modules/objective/translations.ts`, `modules/auth/hooks.ts`, `helpers/error-translations.ts`, `App.tsx`, `routeTree.gen.ts`, `vite.config.ts`, `tsconfig.json` |
| Tests | see Implementation notes |
| Docs | `CONTEXT.md`, [`specs/README.md`](../README.md), « World events » sections in 010, 012, 016, 017, 018, 021, 024, 025, 028, 029, 030, 032, 035, 041, 042, 044, 045, 048, 049, 050, 052, 054, and [`051`](../051-lore-and-story-content/spec.md) |

## Assumptions (confirm on review)

1. **Horde duration and rhythm**: 36 h by default with one wave every 6 h (6 waves), 60 min warning before each wave, arrivals spread over 20 min; first horde 10 days after deployment, then every 14 ± 2 days, announced 48 h ahead.
2. **Hordes hit cities only**, not outposts, and target every human city regardless of size; there is no beginner exemption (beginner protection was rejected), only the size scaling and `HORDE_MIN_POWER` (300).
3. **Horde win never captures** and destroys only what the combat destroyed; it can still loot (≈ 20 % of the lootable stock via bone carts, shelter applies) and kill the garrison as the battle decides.
4. **Horde battles credit the [`034`](../034-rankings/spec.md) military score** as any battle against a system player does.
5. **Scaling formula**: `max(stationed power, empire share) × wave factor (0.5 → 1.6) × difficulty`, using attack + life sums; a simulator-based calibration is left for later if waves feel off.
6. **Server score is a ratio** of horde value destroyed over sent, with tiers at 40 / 60 / 80 %, so it is fair whatever the number of players; rewards are production shares (2 h / 4 h / 8 h, top 10 bonus) claimed in « Objectifs » within 14 days.
7. **Environmental values**: storm production × 0.7 and movement × 1.25; mist movement × 1.1, hidden incoming attacks, spy tier − 1, anonymised markers; regions are organic patches (squares before the outline update) that drift along a track since slice 071.
8. **Caravan** is a direct sale outside the order book (keeping 035's "no system market maker" for the book), 1.5 × the 7-day median price per faction with fixed fallbacks, shared demand `min(3 000, 30 × active players)` lots, 10 % per-player cap, and it counts toward the movement cap.
9. **Crashed convoy** uses [`048`](../048-battle-wreckage/spec.md)'s `cell_wreckage.visible` / `world_event_id` and its emptied callback (`WorldEventPort.onWreckageEmptied`); the stash is shown to every player who explored the cell, and « Récupérer » keeps [`048`](../048-battle-wreckage/spec.md)'s explored-cell rule, so players who never explored the cell must explore it first.
10. **Relic surfacing** is offered only when [`050`](../050-relics/spec.md) has a dig-type relic with a free copy; [`050`](../050-relics/spec.md) owns the site rules and deletes the site through `RelicWorldPort.endSurfacing` when the event ends without a winner.
11. **Durations scale with `GAME_TIME_SCALE`** (unlike the [`052`](../052-quests-and-achievements/spec.md) task resets), and quiet hours apply only at scale 1.
12. **Chat announcements** are French texts generated server-side and stored as `system` messages in the global channel (null author).
13. **Environmental effects apply to system players' locations** too; the AI does not react to them.
14. **Story trigger `relic`**: [`050`](../050-relics/spec.md) relic powers fire story events through `WorldEventService.triggerStory({ code, relic_code, power_id, at })`, once per world; `server_counter` triggers sum `player_counter` codes only.
15. **Horde loot and haul** follow [`048`](../048-battle-wreckage/spec.md)'s corrected rule with one deliberate exception: the horde loots without capturing, the loot is credited to no one, and the horde hauls no wreckage.

## UI consistency (slice 067)

World event page and report coordinates are links (horde cities, region or place; « Voir sur la carte » opens the cell detail); stories and chat announcements are linkified; caravan prices and convoys use resource icons.

## Fog and reconnaissance (slice 064)

Regions and points stay public over the fog; a caravan can be reached on an Inconnu cell; movements from or to a misted region are absent from sightings. See [`064`](../064-fog-and-reconnaissance/spec.md).

## Territory (slice 065)

Hordes never raise passage alerts; mist drops the cells of a path from passage detection, hides the « Voir sur la carte » position and hides other players' territory on misted cells. See [`065`](../065-territory/spec.md).

## Region outline (update, 2026-12-03)

The owner found the square regions too artificial, the mist most of all. A region is now an **organic, lobed patch**:

- **Outline**: the distance from the centre to the edge at angle θ is `radius × 2/√π × (1 + Σ a_k × cos(k × θ + φ_k))`, with harmonics k = 2, 3, 4, 6 and 9.
- **Amplitudes**: 0.14, 0.10, 0.06, 0.035 and 0.02, each kept at 60–100 % by a seeded draw.
- **Seed**: the amplitudes and the phases φ_k are seeded by the centre and the radius only (`region:x:y:r`), so nothing new is stored and every reader computes the same shape.
- **Size**: the mean radius `radius × 2/√π` covers about the area of the old `(2r + 1)²` square. The edge stays between 0.72 and 1.53 radii from the centre (`REGION_EXTENT_FACTOR`).
- **Cells**: a cell is in the region when its centre lies inside the outline (`regionShapeContains`, clipped to the world by `regionContains`).
- **Overlap**: the test (`regionsOverlap`) is conservative, using the farthest reach of both outlines. The centre search scans that reach and counts the settlements really inside.
- **Map**: the map draws the same outline (`regionOutline`, `core/world-event/region-shape.ts`, imported by the web through `@server-core`). The mist is a grey veil with a feathered edge; the storm is a hatched patch with its border. The minimap strokes the outline. `regionEventsAt` uses the same test.
- **Running events**: regions announced or active when this shipped switch to their organic outline at once, around the same centre and radius.

## Halte, redirection et interception (slice 068)

Hordes are never intercepted nor ambushed and never intercept; misted movements cannot be targeted but are caught by ambushes; storm and mist multipliers apply to redirected legs and interceptor candidates; caravan movements may be halted, redirected and intercepted. See [`068`](../068-halt-and-interception/spec.md).

## Occupation, milice et révolte (slice 070)

Hordes fight the militia and never occupy; wave sizing counts the militia's power. See [`070`](../070-occupation/spec.md).

## Nuages mobiles (slice 071)

Storms and mists drift: each gets a track at planning time (a heading and a speed chosen to sweep the most human settlements, centred on the old region centre, now the « cœur »), its outline turns slowly as it travels, and every environmental effect applies to the cells the cloud covers at the instant it is read. The overlap rule runs along both tracks; the start report lists each settlement on the track with its time window; a « MONDE » radio line tells an owner when a cloud reaches or leaves one of their settlements, and a leaving mist pushes the incoming attacks it hid. Events already announced or active when this shipped stay static; scheduled ones got a track at the next tick. See [`071`](../071-drifting-weather/spec.md).

## Readable reports (slice 075)

The horde case of the defender's loot (`resources` = what was taken) is now the general rule for every battle. World event reports get a Headline, a tone and Key facts per 075 §3.5:
- horde: « {événement} terminée : N vagues tenues sur M », with score, server result and rewards;
- environment notice: « … sur vos emplacements jusqu'à … », or a drifting cloud's settlement count;
- chronicle: « Chroniques — … ».

See [`075`](../075-reports-readability/spec.md).

## Entretien des troupes (slice 077)

Horde troops pay no Upkeep. A storm lowers a city's mushroom production, and so the Player's Coverage when stocks are empty. See [`077`](../077-troop-upkeep/spec.md).

## Embellies et ensemencement (slice 076)

- Three favourable environmental codes, `fertile_rain` « Pluie fertile », `clear_sky` « Ciel dégagé » and `tailwind` « Vent porteur », share this slice's lifecycle, regions, overlap test and map layer. Each is planned from its own anchor (`world_event_settings.code_anchors_json`).
- `WORLD_EVENT_POLARITY` gives each environmental code `harmful` or `favourable`. The concurrency rule becomes 3 environmental events, of which 2 harmful and 2 favourable at most, and 5 non-story events.
- `WorldEventView.effects` gains `polarity`, `resource_multipliers` and `solar_multiplier`. `WorldEventView.clearings` lists the open Trouées of a storm or mist.
- `WorldEventModifierCache.covering()` leaves out the cells inside an open Trouée.
- New errors `world-event:clearing-*`. The admin creates the three codes and lists the Trouées.

See [`076`](../076-favourable-weather-and-seeding/spec.md).
