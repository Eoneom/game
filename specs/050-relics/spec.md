# Slice 050 — Relics

**Status**: Implemented on `main` (slice 050, with the six relics and six story chains of [`051`](../051-lore-and-story-content/spec.md) §5–§6): migration `00028_relics`, 18 copies created at boot, rebuild at the Reliquaire, excavation through dig and surfacing sites, data-driven powers (passives with drawbacks, actives on per-power cooldowns, world powers, « ??? » revealed by study, use or trigger, dormant copies), every hook of the effect table, theft on capture, transfers, spy tier ≥ 3, reports, WebSocket events, jobs, admin routes and page, and the web panel, dashboard card, Journal « Reliques » tab, report details and map entry. World events (053) stay behind logged no-op ports. See [Implementation notes](#implementation-notes).

**Index**: Relics

## Summary

Relics are rare objects with strange powers: prototypes from our own era and from the Collapse years, left behind by the AI and climate projects that led to the Collapse (decision « Relics » of [`docs/richness-decisions.md`](../../docs/richness-decisions.md)). The stories found while exploring ([`049`](../049-exploration-sites-events/spec.md)) explain how to get each one:

- **Rebuild** relics are reconstituted from the **complete set of fragments** of their story chain in a new city building, the **« Reliquaire »**, at a high cost.
- **Excavation** relics are **dug up at a private dig site** revealed by the last fragment of their chain, some of them **guarded** (Ash Liturgy cultists, Singularity machines) through a skirmish.

There are **3 copies of each relic per world**, first come, first served. A relic is **held in a city**. Its powers come in four kinds: a **passive bonus with a drawback**, an **active power on a cooldown**, a **world effect** (changes the map, triggers events, **awakens another dormant relic**), and **unknown powers « ??? »** revealed by studying the relic or by using it. Every effect plugs into an existing modifier system (production, energy, combat, defenses, movement speed, carrier capacity, detection, exploration…), listed in [Hooks](#hooks).

Relics **change hands in raids**: when an attack captures the holding city, each relic there has a chance to be **stolen**; otherwise it is evacuated to another city of its owner. Relics are **never shown on public profiles** ([`054`](../054-player-profiles/spec.md)) but a good enough **spy report** reveals them ([`030`](../030-intelligence/spec.md)).

The six first-release relics, their numbers and their chains are content: [`051`](../051-lore-and-story-content/spec.md). This slice is the engine.

**Depends on**: [`007`](../007-buildings-upgrade-queue/spec.md) (buildings), [`014`](../014-requirements-pricing/spec.md) (requirements, pricing), [`015`](../015-resources-model/spec.md) / [`026`](../026-plasma-economy/spec.md) / [`035`](../035-faction-exchange/spec.md) (resources incl. plasma and water), [`010`](../010-troop-movement-combat/spec.md) (movement duration), [`024`](../024-player-combat-pvp/spec.md) (battles, `apply-battle-outcomes.ts`, capture), [`027`](../027-military-economy-technologies/spec.md) (production and combat modifiers), [`029`](../029-city-defenses/spec.md) (defense life, Fortification), [`030`](../030-intelligence/spec.md) (spy tiers, detection), [`039`](../039-confederation-identity/spec.md) (logistics modifier), [`016`](../016-system-controlled-players/spec.md) / [`025`](../025-lawless-human-faction/spec.md) (system players), [`017`](../017-realtime-websocket/spec.md), [`021`](../021-admin-operator-tools/spec.md), [`044`](../044-world-map-revamp/spec.md), [`049`](../049-exploration-sites-events/spec.md) (chains, dig sites, skirmishes, Journal). Pairs with [`048`](../048-battle-wreckage/spec.md) (wreckage reveal), [`052`](../052-quests-and-achievements/spec.md) (counters, `holdsRelic`), [`053`](../053-world-events/spec.md) (world events, « Résurgence »), [`054`](../054-player-profiles/spec.md) (profiles hide relics).

**Implementation order** (the seven richness slices, one migration each in this order): [`048`](../048-battle-wreckage/spec.md) (`00024_battle_wreckage`) → [`054`](../054-player-profiles/spec.md) (`00025_player_profiles`) → [`052`](../052-quests-and-achievements/spec.md) (`00026_objectives`) → [`049`](../049-exploration-sites-events/spec.md) (`00027_exploration_sites`) → **050** (`00028_relics`) → [`051`](../051-lore-and-story-content/spec.md) (content only, no migration) → [`053`](../053-world-events/spec.md) (`00029_world_events`). No hard dependency forces another order: every call from an earlier slice into a later one goes through a port bound to a no-op until the later slice ships. This slice comes after 048 (`revealWreckage`, the loot rule on capture), 052 (`ObjectiveRecorder`, `StoryStatePort.holdsRelic`) and 049 (chains, dig sites, skirmishes, Journal, `spawnSite`; it binds 049's `RelicExcavationPort`). It comes before 051, which writes the six relics and their chains: until then the relic registry is empty and `ensureRelicCopies` creates no row. It comes before 053: `trigger_world_event` and the « Résurgence » finish go through `WorldEventPort` (created by 048), a logged no-op until 053 binds `WorldEventService`, and `RelicWorldPort` is only called once 053 ships.

## Decisions (locked)

| Topic | Decision |
| --- | --- |
| **Copies** | `RELIC_COPIES_PER_WORLD` = **3** per relic; **18** copy rows created at boot, each with a state (`unclaimed`, `reserved`, `held`, `in_transit`). First come, first served under row locks. |
| **Acquisition** | Each relic declares **one** path in content: `rebuild` (Reliquaire, all chain fragments, high cost) or `excavate` (dig event at the chain's dig site). First release: 3 of each ([`051`](../051-lore-and-story-content/spec.md)). |
| **Holding** | A copy is held in **one city** of its holder (never an outpost). A player holds at most **one copy per relic** and **3 copies in total**. |
| **Powers** | Data-driven list per relic: `passive` (effects + drawbacks), `active` (cost, duration, cooldown, optional cell target), `world` (one-shot effect on a trigger). Any power may be `hidden` (« ??? ») until revealed by **study** (Reliquaire), **use** or its **trigger**. Hidden passives still apply. |
| **Dormant** | Some copies start **dormant** (no power works) until awakened by another relic's world effect or by a costly study. |
| **Theft** | On an attacker win that **captures the holding city**: per copy `p = clamp(0.55 − 0.08 × reliquary level + 0.10 × [surviving carriers] + Σ theft deltas, 0.10, 0.90)`. Stolen → held by the attacker in the captured city. Not stolen → evacuated to the defender's best other city; no other city → stolen. A thief who cannot hold it (limits) disperses it back to the world. |
| **Visibility** | Hidden from public profiles, markers and rankings. A successful spy report of **tier ≥ 3** on a city lists the relics held there. |
| **System players** | Can hold relics (only by capturing a city); passives apply, they never activate powers, rebuild or dig. |

## Vocabulary (to add to `CONTEXT.md` on implementation)

**Relic** (FR « relique »):
A unique kind of object with powers, defined in content (`RelicCode`), of which a world holds a fixed number of Relic copies.
_Avoid_: artifact, item, treasure, wonder

**Relic copy** (FR « exemplaire »):
One of the 3 instances of a Relic in a world, unclaimed or held in one city of one Player.
_Avoid_: instance (in UI), token

**Reliquary** (FR « Reliquaire »):
The city building that rebuilds Relics, studies their unknown powers and protects the Relics held in its city against theft.
_Avoid_: vault, museum, temple

**Dormant** (FR « en sommeil »):
A Relic copy whose powers do not work until something awakens it.
_Avoid_: inactive, locked, disabled

## 1. Relic copies

### Copy rows

`ensureRelicCopies()` at boot (after `ensureSites()`, [`049`](../049-exploration-sites-events/spec.md)) inserts the missing `(relic_code, copy_index)` rows for every relic of the content registry, `copy_index` 1…3, `state = unclaimed`, `dormant` from the relic definition (`starts_dormant`). Adding a relic in content adds its rows at the next boot; removing one from content is refused by a content test while rows exist.

| State | Meaning | Fields set |
| --- | --- | --- |
| `unclaimed` | In the world, available to dig or rebuild | — |
| `reserved` | A rebuild is in progress for it | `player_id`, `city_id`, `rebuild_finishes_at` |
| `held` | Held in a city | `player_id`, `city_id`, `acquired_at`, `acquired_via` |
| `in_transit` | Moving between two cities of its holder | `player_id`, `transit_from_city_id`, `transit_to_city_id`, `transit_arrive_at` |

Claiming always runs `SELECT … WHERE relic_code = $1 AND state = 'unclaimed' ORDER BY copy_index LIMIT 1 FOR UPDATE SKIP LOCKED` in the acquiring transaction.

### Holding limits

| Rule | Value | Error / behaviour |
| --- | --- | --- |
| One copy per relic per player | `held` + `reserved` + `in_transit` | Rebuild: `relic:already-held`; dig: the dig event gives the consolation outcome (« Vous possédez déjà cette relique »); theft: dispersal |
| Copies per player | `RELIC_HOLD_LIMIT` = **3** (all states but `unclaimed`) | Rebuild: `relic:hold-limit-reached`; dig / theft: as above |
| Where | Cities only | Dig result goes to a city (below) |

### Dispersal

A copy returns to `unclaimed` (« La relique se perd dans les ruines ») when: a thief cannot hold it, its holder has no city left after a transit or an evacuation, its rebuild city is captured (reserved copy), or an admin releases it. Its cooldowns are reset, its active effects end, its `dormant` flag goes back to the relic's `starts_dormant`. Players whose excavation chain stands at an empty dig site can dig it again ([`049`](../049-exploration-sites-events/spec.md)); rebuild chains can rebuild it.

## 2. Acquisition

### Rebuild (Reliquaire)

| Rule | Value |
| --- | --- |
| Unlock | The relic's chain is **completed** in the player's Journal (all fragments, [`049`](../049-exploration-sites-events/spec.md)) |
| Building | Reliquaire level ≥ **3** in the chosen city |
| Cost | Per relic in content (`rebuild.cost`: plastic, mushroom, plasma, water — tens of thousands, [`051`](../051-lore-and-story-content/spec.md)); debited from the city stock at start |
| Duration | `rebuild.duration_s` in content (12–20 h), scaled by `GAME_TIME_SCALE` |
| Copy | **Reserved at start** (no copy → `relic:no-copy-left`, nothing debited), so a finished rebuild never fails |
| Concurrency | One rebuild per city; a player can rebuild in several cities if limits allow |
| Cancel | `DELETE /relic/rebuild/:city_id`: full refund (like building cancels, [`014`](../014-requirements-pricing/spec.md)), copy back to `unclaimed` |
| Capture of the city | Rebuild cancelled **without refund**, copy dispersed |
| Finish | Job `relic.rebuild-finish` → copy `held` in that city, `acquired_via = rebuild`, `relic` report, `relic:acquired` |

### Excavation (dig event)

The dig event of an excavation chain ([`049`](../049-exploration-sites-events/spec.md)) contains a `relic_dig` effect, usually behind a guardian `skirmish` for guarded relics (« Gardiens des cendres », « Échos de la machine »). 049 resolves it through `RelicExcavationPort.dig({ player_id, relic_code, site_id, origin, at }) → { result: 'claimed' | 'none_left' | 'blocked', copy_id }` (`app/port/relic-excavation.ts`), which this slice implements in `app/command/relic/excavate.ts`. When it applies:

1. Holding limits checked (consolation outcome when blocked, site kept).
2. Claim a copy (`unclaimed` → `held`); none → the consolation outcome (`relic.result = 'none_left'` in the expedition report) and the site stays « vide pour l'instant ».
3. The copy is placed in the expedition's **origin city**, or, when it left from an outpost or the origin is no longer the player's, in the player's city **nearest to the dig site** (ties: oldest). `acquired_via = excavation`.
4. The dig site is deleted, the chain completed, `relic` report + `relic:acquired`.

### Theft

See [Combat, loot and capture](#4-combat-loot-and-capture).

## 3. Powers

### Definition (content)

```ts
export type RelicPowerKind = 'passive' | 'active' | 'world'

export interface RelicPowerDefinition {
  id: string                       // 'compass.corridor'
  kind: RelicPowerKind
  name: string                     // « Couloir de vent »
  description: string              // shown once revealed
  hint?: string                    // shown while hidden, from the stories: « Les notes parlent d'une “aiguille” qui “sent” le métal mort. »
  hidden: boolean
  effects: RelicEffect[]           // passive: permanent; active: for duration or instant; world: once on trigger
  drawbacks?: RelicEffect[]        // the "cost" of a passive (same vocabulary), always listed with it
  active?: { cost?: Partial<Resource>, duration_s?: number, cooldown_s: number, target: 'none' | 'cell' }
  world?: { trigger: 'on_activate' | 'on_acquire' | { held_for_s: number }, cooldown_s?: number, announce?: string }
}

export interface RelicDefinition {
  code: RelicCode
  name: string
  flavour: string                  // short lore paragraph
  faction_flavour: FactionCode | null
  acquisition: 'rebuild' | 'excavate'
  chain: ChainId
  starts_dormant: boolean
  rebuild?: { cost: Resource, duration_s: number }
  powers: RelicPowerDefinition[]   // 2–4
}
```

Files: `apps/server/src/content/relics/<code>.ts`, `content/relics/index.ts`, validated in `content/relics/content.spec.ts` (ids unique, numbers in the bounds of the effect table, one chain per relic and the chain's `acquisition` matches, every hidden power has a `hint`, every `awaken_relic` target starts dormant or has a dormant path, `world.held_for_s` ≥ 1 h).

### Effect vocabulary and hooks

`scope`: `city` = the holding city only; `player` = all the holder's cities and movements. Multipliers stack **multiplicatively** with technologies and faction bonuses; the same relic never stacks with itself (one copy per player anyway).

| Effect | Params | Bounds | Hook (existing system) |
| --- | --- | --- | --- |
| `production_multiplier` | `resource` (plastic, mushroom, plasma, water), `value`, `scope` | 0.5–1.5 | `AppService.getCityEarningsBySecond` and `getCityProductionBreakdown` (after `getProductionTechnologyMultipliers` × `getProductionFactionMultipliers`); the breakdown gets a « Relique » line |
| `energy_consumption_multiplier` | `value`, `scope: city` | 0.8–1.3 | `AppService.getCityEnergyConsumptionBreakdown` |
| `combat_attack_multiplier` / `combat_life_multiplier` | `value`, `when`: `attacking_from_city` \| `defending_city` \| `always` | 0.8–1.3 | Battle snapshot in `app/saga/finish/attack.ts`: multiplied into `attacker_modifiers` (movement origin = holding city for `attacking_from_city`) and `defender_modifiers` (target = holding city); shown in battle reports with the 027 modifiers |
| `defense_life_multiplier` | `value`, `scope: city` | 1–1.3 | `AppService.getFortificationMultiplier` consumer in the battle snapshot, for the holding city's defenses ([`029`](../029-city-defenses/spec.md)) |
| `movement_speed_multiplier` | `value`, `applies`: `all` \| `combat` \| `non_combat`, `from`: `city` \| `player` | 0.8–1.4 | `TroopService.getMovementDuration` inputs computed in `app/command/troop/movement/create.ts`, `POST /troop/movement/estimate` and `createReturnBaseTrip`; snapshotted at creation like Propulsion ([`010`](../010-troop-movement-combat/spec.md)); the wizard's « Bonus appliqués » lists it |
| `carrier_capacity_multiplier` | `value`, `scope: player` | 1–1.3 | `AppService.getLogisticsModifier().transport_capacity` consumers (transport, loot, expedition capacity) |
| `detection_bonus` | `levels` (attacks targeting the holding city) | 1–2 | `app/query/troop/movement/incoming.ts` → `IntelService.toIncomingAttackView({ detection_level + bonus })` for that target; also `movement:incoming` emission threshold |
| `conceal_outgoing_attacks` | — (active only) | — | `createTroopMovement` sets `movement.concealed = true` on attacks leaving the holding city during the effect; `incoming.ts` and the `movement:incoming` emitter skip concealed movements |
| `loot_shelter_multiplier` | `value`, `scope: city` | 1–2 | `shelterCapacityOfTarget` in `apply-battle-outcomes.ts` ([`028`](../028-command-center-shelter/spec.md)) |
| `theft_chance_delta` | `value` | −0.3–0.3 | Theft formula below |
| `expedition_reward_multiplier` | `value`, `scope: player` | 1–1.5 | `resources` effects of site events ([`049`](../049-exploration-sites-events/spec.md)), before the capacity cap |
| `system_aggression` | `faction` (system faction code), `score` | 0–1 000 | System planner target scoring (`core/player/system/`, next to `human_target_score_bonus`, [`025`](../025-lawless-human-faction/spec.md)): the holder's cities get `+score` for that faction's AI |
| `grant_resources` | `resource`, `production_hours` (instant) | 1–6 h | Deposits `hours × city earnings per second × 3600` of that resource into the holding city stock (`depositUpToCapacity`) |
| `troop_toll` | `ratio`, `roles?` (instant drawback) | 0.01–0.2 | Removes `floor(count × ratio)` from each eligible stack in the holding city |
| `reveal_area` | `radius` around the target cell (instant) | 1–8 | `exploration.exploreCells` for the holder over the Manhattan disc + [`048`](../048-battle-wreckage/spec.md)'s `revealWreckage({ player_ids: [holder], cell_ids: <disc>, seen_at, source: 'exploration' })` |
| `spawn_sites` | `type`, `count`, `radius` around the holding city (instant) | 1–5, radius ≤ 12 | `spawnSite({ type, count, region: { center: holding city, radius } })` of [`049`](../049-exploration-sites-events/spec.md) (spawn rules apply; fewer when no free cell) |
| `awaken_relic` | `relic` (instant, world) | — | Sets `dormant = false` on every dormant **held** copy of that relic; holders get `relic:awakened` and a report |
| `trigger_world_event` | `code` (story event code, instant, world) | — | `WorldEventService.triggerStory({ code, relic_code, power_id, at })` of [`053`](../053-world-events/spec.md), called through `WorldEventPort.triggerStory` ([section 12](#relic-triggered-story-events)); logged no-op until 053 ships |

### Kinds

| Kind | Behaviour |
| --- | --- |
| `passive` | Applies while the copy is `held`, awake, in its city. Drawbacks apply under the same conditions and are always listed next to the bonus. |
| `active` | « Activer » from the relic panel: checks awake, `cooldown_until ≤ now`, cost in the holding city stock, target (`cell`: any world cell, coordinates); debits the cost, applies instant effects, inserts a `relic_effect` row for duration effects (`ends_at = now + duration`), sets `cooldown_until = now + cooldown`. Job `relic.effect-end` emits `relic:effect-ended`. Hooks read live rows (`ends_at > now`), so no job is needed for correctness. |
| `world` | Fires once per trigger: `on_activate` behaves like an active (cooldown); `on_acquire` when the copy is acquired by a player who never fired it (`relic_world_trigger` row); `held_for_s` by job `relic.world-trigger` scheduled at acquisition, cancelled on change of hands. `announce` (optional) broadcasts `relic:world-effect` with a flavour line to every connected player — never the holder's name or location. |

### Unknown powers « ??? »

| Topic | Rule |
| --- | --- |
| Display | A hidden, unrevealed power shows « ??? », its kind (« Pouvoir passif inconnu », « Pouvoir actif inconnu », « Effet inconnu ») and its `hint`. A hidden passive's effect in breakdowns reads « Influence inconnue (relique) ». |
| Knowledge | Per **player** and relic (`relic_knowledge`), kept forever, even after losing the copy (the Journal remembers). |
| Study | « Étudier » in the Reliquaire (level ≥ **2**) of the holding city: reveals the **first** unrevealed hidden power of that copy's relic. Cost `RELIC_STUDY_COST` = **5 000 plasma + 500 water**, duration **8 h × (1 − 0.1 × (level − 2))**, scaled. One study per city; cancel refunds. Job `relic.study-finish`. |
| Use | Activating a hidden active reveals it (its effects apply; the result says what happened). |
| Trigger | A hidden world effect or hidden drawback is revealed when it fires. |
| Awakening study | For a **dormant** copy: « Éveiller » (Reliquaire level **5**): **30 000 plasma + 3 000 water**, **48 h**, scaled; sets `dormant = false` for that copy. |

## 4. Combat, loot and capture

### Theft on capture

In `applyBattleOutcomes` (`apps/server/src/app/command/combat/apply-battle-outcomes.ts`), in the `attacker_wins && target_kind = city` branch (a capture: never a horde battle of [`053`](../053-world-events/spec.md), which does not capture), **after** the ownership transfer and before the reports, for each copy `held` in the city (locked). Since [`048`](../048-battle-wreckage/spec.md) a capture takes **no loot** (the whole stock changes hands with the city) and the surviving carriers haul wreckage into the captured city; the theft roll is independent of both:

```
p_theft = clamp(RELIC_THEFT_BASE − RELIC_THEFT_PER_RELIQUARY_LEVEL × reliquary_level
                + RELIC_THEFT_CARRIER_BONUS × [attacker has ≥ 1 surviving carrier]
                + Σ theft_chance_delta of the defender's awake held relics (city scope),
                RELIC_THEFT_MIN, RELIC_THEFT_MAX)
RELIC_THEFT_BASE = 0.55, PER_RELIQUARY_LEVEL = 0.08, CARRIER_BONUS = 0.10, MIN = 0.10, MAX = 0.90
```

The roll uses the injectable random source (stored in the report).

| Result | Effect |
| --- | --- |
| Stolen, thief can hold it | Copy stays in the city, now the attacker's: `player_id = attacker`, `acquired_via = theft`, active effects of the copy end, cooldown kept. |
| Stolen, thief cannot hold it (limits, or attacker is system-controlled at its limits) | **Dispersal**. |
| Not stolen | **Evacuated**: moved instantly to the defender's other city with the highest Reliquaire level (then nearest, then oldest). |
| Not stolen, defender has no other city | Treated as stolen (« Plus aucun refuge »). |
| Reserved copy (rebuild in progress) | Rebuild cancelled without refund, copy dispersed. |
| Copy `in_transit` | Not in the city: unaffected. |

Battle report outcome (`report_battle.outcome_json`, [`012`](../012-communication-reports/spec.md)) gains `relics: { code, name, result: 'stolen' | 'evacuated' | 'dispersed', p_theft, roll }[]` — the attacker sees `stolen` / `dispersed` entries only, the defender all of them. Each holder change also writes a `relic` report.

### Other interactions

| Topic | Rule |
| --- | --- |
| Loot | Relics are not resources: never looted, never sheltered, never part of the stock. They change hands only through the theft roll on a capture (which takes no loot, [`048`](../048-battle-wreckage/spec.md)); a horde win ([`053`](../053-world-events/spec.md)) loots without capturing and never touches relics. |
| Defender win / draw | No effect on relics. |
| Outposts | Hold no relic; attacking an outpost never involves relics. |
| Reinforcements ([`033`](../033-alliances/spec.md)) | Reinforcement owners' relics do not apply to the host's battle (relic modifiers are per city owner); their own `combat_*` multipliers with `always` apply to their stacks through `defender_owner_modifiers`. |
| Transfer to dodge an attack | Transfers take time and have a 24 h cooldown (below); a copy in transit is safe but inactive. |
| Military value / rankings ([`034`](../034-rankings/spec.md)) | Unchanged; relics give no score. |

### Transfer between own cities

`POST /relic/:copy_id/transfer { city_id }`: copy `held` → `in_transit`; duration = Manhattan distance × 10 000 ms / `RELIC_TRANSFER_SPEED` (**1.0**), scaled like movements; powers inactive during transit; `RELIC_TRANSFER_COOLDOWN_S` = **24 h** between transfers of a copy. Job `relic.transfer-arrive`: lands in the target city if still owned, else in the holder's city nearest to the target, else dispersal. Not a movement row (no troops, not in the movement cap, not visible to others).

## 5. Reliquaire (building)

| Field | Value |
| --- | --- |
| Enum / wire code | `RELIQUARY` / `reliquary` |
| FR name | « Reliquaire » |
| Requirements ([`014`](../014-requirements-pricing/spec.md)) | `research_lab` ≥ 5, `central_inductor` ≥ 3 |
| Costs (`base` / `multiplier`) | plastic 6 000 / 1.9, mushroom 5 000 / 1.9, plasma 800 / 1.9, duration 900 s / 1.8 |
| Energy | `base` 40, `multiplier` 1.25 |
| Max level | **5** — new `BUILDING_MAX_LEVEL` map in `core/building/constant/` with this single entry; `building:max-level-reached` on upgrade beyond |
| Counts toward | The city's building level cap (150 plus 50 per Agrandissement level since slice 074), like other buildings |

| Level | Unlocks |
| --- | --- |
| 1 | Relic panel in the city; theft protection −8 % |
| 2 | « Étudier » (unknown powers); −16 % |
| 3 | « Reconstituer » (rebuild); −24 % |
| 4 | Study 10 % faster per level above 2; −32 % |
| 5 | « Éveiller » (dormant copies); −40 % |

Holding a relic does **not** require a Reliquaire (a captured or excavated relic can sit in any city); the building is protection, study and rebuild.

Migration inserts level-0 `reliquary` rows for existing cities (same pattern as `00017_water`). System players do not build it (planner unchanged).

## 6. Spy reports

[`030`](../030-intelligence/spec.md) tier table, city column, gains at **tier ≥ 3**: « + relics held (name) ». `report_spy.metadata_json.relics?: { code, name }[]` (copies `held` in the city at arrival; `reserved` and `in_transit` not listed). The spy owner sees the relic name and the powers **they** know (their own `relic_knowledge`), « ??? » otherwise. Outposts never have relics. The targets overlay of [`044`](../044-world-map-revamp/spec.md) shows a small « ✦ » badge on a target whose latest report listed relics.

## 7. API

Auth required; shapes in `packages/api-client/src/endpoints/relic/`.

### `GET /relic`

```ts
export interface RelicPowerView {
  id: string
  kind: 'passive' | 'active' | 'world'
  revealed: boolean                     // false → name/description null, hint shown
  name: string | null
  description: string | null
  hint: string | null
  effects_text: string[]                // « +25 % plasma dans la ville » (server-formatted FR), empty when hidden
  drawbacks_text: string[]
  active: { cost: Partial<Resource>, duration_s: number | null, cooldown_s: number, target: 'none' | 'cell' } | null
}

export interface RelicCopyView {
  id: string
  relic_code: RelicCode
  state: 'held' | 'reserved' | 'in_transit'
  dormant: boolean
  city: { id: string, name: string, coordinates: Coordinates }
  acquired_at: number | null
  acquired_via: 'rebuild' | 'excavation' | 'theft' | 'admin' | null
  cooldown_until: number | null
  transfer_available_at: number | null
  transit: { to_city_id: string, arrive_at: number } | null
  rebuild_finishes_at: number | null
  active_effects: { power_id: string, ends_at: number, target: Coordinates | null }[]
  study: { finishes_at: number, kind: 'study' | 'awaken' } | null
}

export interface RelicCatalogueEntry {
  code: RelicCode
  name: string
  flavour: string
  faction_flavour: FactionCode | null
  acquisition: 'rebuild' | 'excavate'
  chain: { id: ChainId, status: 'not_started' | 'in_progress' | 'completed', step: number, total: number }
  copies_available: number              // unclaimed copies in the world (0–3)
  powers: RelicPowerView[]
  rebuild: { cost: Resource, duration_s: number, available: boolean, blocked_reason: string | null } | null
}

export interface RelicDataResponse {
  copies: RelicCopyView[]               // the player's copies (any state but unclaimed)
  catalogue: RelicCatalogueEntry[]      // relics the player knows of: chain started, held now or before, or seen in a spy report
  limits: { held: number, max: number }
}
```

### Commands

| Route | Body | Errors |
| --- | --- | --- |
| `POST /relic/rebuild` | `{ city_id, relic_code }` | `relic:chain-not-completed`, `relic:reliquary-level-too-low`, `relic:rebuild-in-progress`, `relic:no-copy-left`, `relic:already-held`, `relic:hold-limit-reached`, pricing errors (`resource:insufficient`…) |
| `DELETE /relic/rebuild/:city_id` | — | `relic:no-rebuild` |
| `POST /relic/:copy_id/activate` | `{ power_id, target?: Coordinates }` | `relic:not-holder`, `relic:not-held` (transit, reserved), `relic:dormant`, `relic:power-not-active`, `relic:on-cooldown`, `relic:invalid-target`, resource errors |
| `POST /relic/:copy_id/study` | `{ kind: 'study' \| 'awaken' }` | `relic:reliquary-level-too-low`, `relic:nothing-to-study`, `relic:not-dormant`, `relic:study-in-progress`, resource errors |
| `DELETE /relic/:copy_id/study` | — | `relic:no-study` |
| `POST /relic/:copy_id/transfer` | `{ city_id }` | `relic:transfer-cooldown`, `relic:invalid-transfer-target`, `relic:not-held` |

Responses return the updated `RelicCopyView`.

### Changed endpoints

| Endpoint | Change |
| --- | --- |
| `GET /city/:city_id` (production / energy breakdown, `app/query/city/get.ts`) | « Relique » lines (`source: 'relic'`, name or « Influence inconnue »). |
| `POST /troop/movement/estimate` | `modifiers.relic_speed_multiplier` for the « Bonus appliqués » line. |
| `GET /communication/report/:report_id` | `relic` for `type = relic`; `relics` in battle outcome; `relics` in spy metadata. |
| `GET /journal` ([`049`](../049-exploration-sites-events/spec.md)) | Chain arcs link to `RelicCatalogueEntry` via `chain.relic`. |

### Admin ([`021`](../021-admin-operator-tools/spec.md))

| Route | Effect |
| --- | --- |
| `GET /admin/relics` | All 18 copies: state, holder, city, dormant, cooldown, active effects, rebuilds, studies. |
| `POST /admin/relics/:copy_id/release` | Disperse (back to `unclaimed`). |
| `POST /admin/relics/:copy_id/assign` | `{ city_id }` — give an unclaimed copy to a city's owner (limits ignored, logged). |
| `POST /admin/relics/:copy_id/reset` | Clear cooldown, end active effects, cancel world trigger jobs. |
| `POST /admin/relics/:copy_id/awaken` | `dormant = false`. |

Web: a « Reliques » table on `/admin` (`modules/admin/relics/`).

## 8. Reports and realtime

### `relic` report

`ReportType.RELIC = 'relic'` (« Relique »), `report_relic` (`report_id` PK, `relic_code`, `copy_id`, `metadata_json`):

| `event` | Recipient | Extra |
| --- | --- | --- |
| `rebuilt` / `excavated` | Holder | city |
| `stolen` | Thief and victim | battle report id, `p_theft`, roll, city |
| `evacuated` | Owner | from / to city |
| `dispersed` | Previous holder | reason |
| `transferred` | Holder | from / to city |
| `awakened` | Holder | by (`world_effect` \| `study` \| `admin`) |
| `power_revealed` | Holder | power id, by (`study` \| `use` \| `trigger`) |
| `world_effect` | Holder | power id, what happened (cells revealed, sites spawned, copies awakened) |

### WebSocket ([`017`](../017-realtime-websocket/spec.md))

| `AppEvent` | Payload | To |
| --- | --- | --- |
| `relic:acquired` | `copy_id`, `relic_code`, `city_id`, `via` | New holder |
| `relic:lost` | `copy_id`, `relic_code`, `reason` (`stolen` \| `evacuated` \| `dispersed`) | Previous holder (evacuated: same owner) |
| `relic:effect-started` / `relic:effect-ended` | `copy_id`, `power_id`, `ends_at` | Holder |
| `relic:rebuild-finished` / `relic:study-finished` | `copy_id`, `city_id` | Holder |
| `relic:awakened` | `copy_id`, `relic_code` | Holder |
| `relic:world-effect` | `relic_code`, `message` (FR flavour line) | **Every** connected player (only for powers with `announce`) |

Web listener `modules/relic/ws-listener.ts`: toasts and invalidation of `['relic']`, the city production breakdown, `['world', 'sites']`, `['world', 'exploration']`.

## 9. Persistence

Migration `00028_relics` (fifth in the implementation order, after `00027_exploration_sites`):

| Table / column | Definition |
| --- | --- |
| `relic_copy` | `id uuid pk`, `relic_code text`, `copy_index smallint`, `state text`, `dormant boolean`, `player_id uuid null fk player`, `city_id uuid null fk city`, `acquired_at timestamptz null`, `acquired_via text null`, `cooldown_until timestamptz null`, `last_transfer_at timestamptz null`, `rebuild_finishes_at timestamptz null`, `transit_from_city_id uuid null`, `transit_to_city_id uuid null`, `transit_arrive_at timestamptz null`, `rebuild_cost_json jsonb null` (refund on cancel); unique `(relic_code, copy_index)`; index `(player_id)`, `(city_id)` |
| `relic_effect` | `id uuid pk`, `copy_id uuid fk relic_copy on delete cascade`, `power_id text`, `player_id uuid`, `city_id uuid`, `target_x int null`, `target_y int null`, `started_at`, `ends_at`; index `(city_id, ends_at)`, `(player_id, ends_at)` |
| `relic_knowledge` | `player_id uuid`, `relic_code text`, `power_id text`, `revealed_at`, `source text`; pk `(player_id, relic_code, power_id)` |
| `relic_seen` | `player_id uuid`, `relic_code text`, `seen_at`; pk — catalogue entries known from spy reports or past holding |
| `relic_study` | `id uuid pk`, `copy_id uuid`, `city_id uuid unique`, `player_id uuid`, `kind text`, `cost_json jsonb`, `started_at`, `finishes_at` |
| `relic_world_trigger` | `copy_id uuid`, `power_id text`, `player_id uuid`, `fired_at`; pk `(copy_id, power_id, player_id)` |
| `report_relic` | `report_id uuid pk fk report on delete cascade`, `relic_code text`, `copy_id uuid`, `metadata_json jsonb` |
| `movement.concealed` | `boolean not null default false` |
| `building` rows | Level-0 `reliquary` row for every existing city |

Jobs (pg-boss): `relic.rebuild-finish`, `relic.study-finish`, `relic.effect-end`, `relic.world-trigger`, `relic.transfer-arrive` — each idempotent (state checked under lock), cancelled or ignored on change of hands.

## 10. System players

| Topic | Rule |
| --- | --- |
| Acquisition | Only by capturing a holding city (theft rules, same limits). |
| Powers | Passives and drawbacks apply; actives and `on_activate` world powers are never used; `on_acquire` / `held_for` world powers fire normally (no announcement names them). |
| Planner | Unchanged except the `system_aggression` scoring hook. No Reliquaire, no study, no transfer. |
| Guardians | Dig guardians are authored skirmish stacks ([`049`](../049-exploration-sites-events/spec.md)), not Harrow or Alpha troops. |
| Recovering relics from system players | Capturing their city triggers the normal theft roll (their Reliquaire level is 0). |

## 11. Web UI

### Relic panel (city)

On the **Reliquaire** building details (`modules/building/details`) and as a section of the city dashboard ([`042`](../042-city-dashboard/spec.md)) card « Reliques » (only when the city holds or rebuilds a relic, or has a Reliquaire):

```
┌ RELIQUAIRE niv. 3 — Protection contre le vol : −24 % ────────────────┐
│ [art 128] LE PRISME OSTREL                            Exemplaire 2/3 │
│           Acquis le 12/11 par reconstitution                         │
│  Passif  +25 % plasma dans la ville · Coût : +10 % consommation d'énergie │
│  Actif   Surcharge — +4 h de production de plasma   [Activer · 300 💧] │
│          Recharge : 18 h 12                                          │
│  ???     Pouvoir actif inconnu — « Les notes parlent d'un chant… »   │
│          [Étudier · 5 000 plasma · 500 eau · 8 h]                    │
│  [Transférer vers…]                                                  │
├──────────────────────────────────────────────────────────────────────┤
│ RECONSTITUER  La Clé du Protocole Rempart — schéma complet           │
│   60 000 ▣ 80 000 ◍ 20 000 ✦ 3 000 💧 · 16 h · 1 exemplaire restant  │
│   [Reconstituer]                                                     │
└──────────────────────────────────────────────────────────────────────┘
```

- Cell-target actives open a coordinates picker (X / Y, « Choisir sur la carte » navigates to the map with the cell menu entry below).
- Dormant copies show « En sommeil » and greyed powers, with « Éveiller » at level 5.
- Copies in transit show the countdown; reserved copies the rebuild progress bar.

### Map ([`044`](../044-world-map-revamp/spec.md))

- Cell menu: « Utiliser une relique ici » when the player holds an awake copy with a `cell`-target active off cooldown → confirmation popover with the power and cost.
- Active area effects briefly outline the revealed disc after use.

### Journal ([`049`](../049-exploration-sites-events/spec.md))

New tab **« Reliques »**: catalogue entries (art, name, flavour, acquisition path, chain progress « Étape 4 / 6 », « Exemplaires encore dans le monde : 2 / 3 », powers known / « ??? » with hints), and the player's held copies with links to their city panel. Chain arcs show their relic block.

### Reports

`modules/communication/report/relic-details.tsx` per `event`; battle report details list relics stolen / evacuated / dispersed with the theft odds; spy details list relics at tier ≥ 3.

### Art ([`047`](../047-original-artwork/spec.md) conventions)

`apps/web/public/relics/<code>.png` (1024², object centred, mid-dark background, no text) and `apps/web/public/buildings/reliquary.png`; briefs in [`051`](../051-lore-and-story-content/spec.md). Resolver `relicImageSrc` in `modules/relic/image.ts`; placeholder allowed for the first merge if tracked, and added to 047's uniqueness test. **Drawn** ([`047`](../047-original-artwork/spec.md)): the six relics and the Reliquaire have their pictures and are in the uniqueness test.

## 12. Quests, objectives and world events

### Objectives ([`052`](../052-quests-and-achievements/spec.md))

| 052 contract | Implementation here |
| --- | --- |
| `ObjectiveRecorder.count({ player_id, counter: 'relics_obtained' })` | In the transaction that makes a player a holder: rebuild finish, excavation (chain dig or « Résurgence »), theft (not evacuation, transfer or admin assign). |
| `ObjectiveRecorder.count({ player_id, counter: 'relic_powers_used' })` | On each successful activation (`active` and `on_activate` world powers). |
| `StoryStatePort.holdsRelic({ player_id, relic_code })` | True when the player has a copy of that relic `held` or `in_transit` (backs the `story:holds_relic:<relic_code>` metric). |

The achievements built on these counters are private (052), consistent with relics never being public.

### « Résurgence » ([`053`](../053-world-events/spec.md))

`RelicWorldPort` (`app/port/relic-world.ts`, implemented in `app/command/relic/world-port.ts`):

| Method | Rule |
| --- | --- |
| `pickSurfacingCandidate()` | An `excavate` relic with ≥ 1 `unclaimed` copy and no active `surfacing` site; prefers the one with the most unclaimed copies, then content order. `null` otherwise. |
| `surfaceSite({ relic_code, cell, world_event_id })` | Creates a `surfacing` site ([`049`](../049-exploration-sites-events/spec.md)) on that cell (must be free; else the nearest free cell) with `relic_code`, `world_event_id`, `expires_at` = the event's end. Its event is the relic chain's **dig event** (guardians included) **without** the chain fragment: anyone can attempt it, any number of times, without the chain. |
| Dig success | Same claim and placement as an excavation (`acquired_via = excavation`, limits apply: a blocked player gets « Vous ne pouvez pas porter cette relique » and the site stays); then the site is deleted and `WorldEventService.finish({ world_event_id, at })` is called through `WorldEventPort.finish` in the same transaction. |
| `endSurfacing({ world_event_id })` | Called by 053 when the event finishes or is cancelled without a winner: deletes the `surfacing` site (pending site events on it resolve as « Le terrain a changé », 049); the copy stays `unclaimed`. |

### Relic-triggered story events

`trigger_world_event { code }` calls `WorldEventService.triggerStory({ code, relic_code, power_id, at })` ([`053`](../053-world-events/spec.md) « Story events ») through `WorldEventPort.triggerStory`, inside the transaction that fires the power. `code` names a story event of `STORY_EVENTS` ([`051`](../051-lore-and-story-content/spec.md)) whose trigger is `{ kind: 'relic', relic_code, power_id }` with this relic and power; 053 ignores (and logs) a mismatch. Story events fire once per world (053), so later activations of the same power skip this effect silently (`{ fired: false }`; the rest of the power still applies). Until 053 ships the port is a logged no-op.

## Testing

| Area | Cases |
| --- | --- |
| Copies | Boot creates 3 rows per relic, idempotent; concurrent claims on the last copy (one wins, other gets the consolation / `relic:no-copy-left`); limits per relic and total. |
| Rebuild | Chain completion required; level 3; cost debited; copy reserved; cancel refunds and releases; finish job; capture cancels without refund and disperses. |
| Excavation | Dig effect claims; placement in origin city / nearest city; none left → consolation and site kept; limits → consolation. |
| Powers | Each effect type through its hook (production breakdown line, energy, battle snapshot attack / life for attacking and defending, defense life, movement duration from city / player / combat / non-combat, carrier capacity, detection bonus, concealed attacks hidden from incoming and from `movement:incoming`, shelter, expedition rewards, AI aggression score, grant resources, troop toll, reveal area + wreckage hook, spawn sites, awaken, world event no-op). Multiplicative stacking with 027 / 036 / 039. Dormant copies apply nothing. |
| Actives | Cooldown, cost, target validation, duration rows read live, end job event, change of hands ends effects and keeps cooldown. |
| Unknown | Hidden passive applies and shows « Influence inconnue »; study reveals the first hidden power; use reveals a hidden active; trigger reveals a hidden world effect; knowledge survives losing the copy. |
| World triggers | `on_acquire` once per player per copy; `held_for` scheduled and cancelled on loss; announcement payload has no holder data. |
| Theft | Formula and clamps with injected rolls (reliquary 0–5, carriers, deltas); stolen / evacuated (best city choice) / no refuge / dispersed on limits; reserved and in-transit copies; battle report entries per perspective; `relic` reports. |
| Transfer | Duration, cooldown, inactive in transit, target lost → nearest city → dispersal. |
| Spy | Tier 3 lists held relics; tier 2 does not; powers per spy owner's knowledge; `relic_seen` recorded. |
| Reliquaire | Requirements, costs, max level 5, theft protection per level, migration rows. |
| Content | Validation tests on the real relic files. |
| Web | Relic panel states (held, dormant, cooldown, transit, rebuild, study), activation with target, Journal « Reliques » tab, report details, map menu entry. |

## Out of scope

- Relics on public profiles, rankings or alliance views (explicitly hidden).
- Trading or gifting relics; exchange orders for relics.
- Relics held in outposts; destroying a relic.
- Alliance-wide relic effects.
- System players actively using, rebuilding or seeking relics.
- Recovering a dispersed copy's previous cooldown or knowledge for others.

## Spec cross-links to update on implementation

| Spec | Update |
| --- | --- |
| [`007`](../007-buildings-upgrade-queue/spec.md) / [`014`](../014-requirements-pricing/spec.md) | Reliquaire building, requirements, costs, `BUILDING_MAX_LEVEL`. |
| [`010`](../010-troop-movement-combat/spec.md) | Relic speed multiplier at creation; `movement.concealed`. |
| [`012`](../012-communication-reports/spec.md) | `relic` report type, battle outcome `relics`, spy `relics`. |
| [`017`](../017-realtime-websocket/spec.md) | Relic events, `relic:world-effect` broadcast. |
| [`021`](../021-admin-operator-tools/spec.md) | Relic admin routes and table. |
| [`024`](../024-player-combat-pvp/spec.md) | Theft step in `applyBattleOutcomes`; relic combat modifiers in the snapshot. |
| [`025`](../025-lawless-human-faction/spec.md) / [`016`](../016-system-controlled-players/spec.md) | `system_aggression` scoring; system players holding relics. |
| [`027`](../027-military-economy-technologies/spec.md) / [`029`](../029-city-defenses/spec.md) / [`039`](../039-confederation-identity/spec.md) | Relic multipliers stacking with technologies, Fortification and logistics. |
| [`030`](../030-intelligence/spec.md) | Tier ≥ 3 relics; detection bonus; concealed attacks. |
| [`042`](../042-city-dashboard/spec.md) | « Reliques » card. |
| [`044`](../044-world-map-revamp/spec.md) | « Utiliser une relique ici »; relic badge on targets. |
| [`047`](../047-original-artwork/spec.md) | Relic and Reliquaire art in the uniqueness test. |
| [`049`](../049-exploration-sites-events/spec.md) | `relic_dig` effect through `RelicExcavationPort`, `surfacing` sites, Journal « Reliques » tab. |
| [`052`](../052-quests-and-achievements/spec.md) | `relics_obtained`, `relic_powers_used`, `holdsRelic` as shipped. |
| [`048`](../048-battle-wreckage/spec.md) | `revealWreckage` for relic `reveal_area`; `WorldEventPort` gains `triggerStory` and `finish`. |
| [`051`](../051-lore-and-story-content/spec.md) | The six relics, their chains and the `relic`-triggered story events as shipped. |
| [`053`](../053-world-events/spec.md) | `RelicWorldPort` (`pickSurfacingCandidate`, `surfaceSite`, `endSurfacing`) as shipped; story trigger kind `relic` and `WorldEventService.triggerStory` / `finish` bound to `WorldEventPort`. |
| [`054`](../054-player-profiles/spec.md) | Confirm relics are absent from profiles. |
| `CONTEXT.md` | Vocabulary above. |

> **Since [`048`](../048-battle-wreckage/spec.md) (implemented)**: relic `reveal_area` calls `revealWreckage` (`app/command/wreckage/reveal.ts`, source `exploration`). `WorldEventPort` exists in `app/port/world-event.ts` with `onWreckageEmptied` (bound to `NoopWorldEventPort` in `adapter/world-event.ts` through `Factory.getWorldEventPort()`); 050 adds `triggerStory` and `finish`. Loot is no longer taken on a capture, so relic theft stays independent of loot.

> **Since [`052`](../052-quests-and-achievements/spec.md) (implemented)**: count `relics_obtained` and `relic_powers_used` with `Factory.getObjectiveRecorder().count` in the transaction of each fact, and implement `StoryStatePort.holdsRelic` (`app/port/story-state.ts`).

> **Since [`049`](../049-exploration-sites-events/spec.md) (implemented)**: `RelicExcavationPort` (`app/port/relic-excavation.ts`, `NoRelicExcavationPort` answering `none_left`) is called for `relic_dig` effects; `StoryStatePort.holdsRelic` answers false; `spawnSite({ type, count, region })` (`app/command/site/spawn.ts`) is ready for relic world effects; `surfacing` sites have their kind, columns (`relic_code`, `world_event_id`) and map marker but no creator yet (`RelicWorldPort` comes with 050). Bind the real port in `Factory.getRelicExcavationPort`.

## Implementation notes

- **Content** (`apps/server/src/content/relics/`): `schema.ts` (the effect vocabulary and definitions of [Definition](#definition-content)), one module per relic, `index.ts` (`RELIC_CONTENT`: relics in content order, by code, powers by id; `Factory.getRelicContent()`), `validate.ts` (bounds of the effect table, one chain per relic with the same acquisition, every hidden power hinted by a quote of a chain fragment flagged `relic_hint` and owned before the relic, `awaken_relic` targets that start dormant, `held_for_s` ≥ 1 h, instant effects never passive, texts and typography). The server refuses to start on a problem (`relic:invalid-content`), like the exploration content.
- **Copies** (`relic_copy`): cooldowns are **per power** (`cooldowns_json`, power id → end) instead of the single `cooldown_until` column, since the Prisme has an active (24 h) and an `on_activate` world power (7 days); `RelicCopyView` keeps `cooldown_until` (the latest running end) and adds `cooldowns`. Claims use `FOR UPDATE SKIP LOCKED`; limits read the player's copies under lock (`lockByPlayer`). « Oldest city » ties use the city list order (cities have no creation date).
- **Engine** (`core/relic/`): `modifiers.ts` folds the active effects for each hook, `theft.ts` (formula, evacuation and nearest-city choices), `format.ts` (French `effects_text`), `service.ts` (limits, study and transfer durations, theft protection), `report.ts`, `type.ts`, `constant/rules.ts`, `error.ts`. Durations, cooldowns and the transfer cooldown are scaled by `GAME_TIME_SCALE`.
- **Hooks** go through one port, `RelicPort` (`app/port/relic.ts`, `Factory.getRelicPort()`, `adapter/relic/port.ts`): `activeEffects` (passives and drawbacks of awake held copies, hidden ones included, plus live `relic_effect` rows, `app/query/relic/effects.ts`), `revealToSpy`, `captureCity`, `writeCaptureReports`. `AppService.getRelicEffects` serves production (`relic_production_multiplier` and « Relique » lines), energy consumption, the logistics carrier capacity, `getRelicSpeedMultiplier` (create, estimate, return trips), the battle snapshot (attack / life per side, `defense_life` added to `CombatModifiers`), shelter, expedition rewards, detection and concealment (`movement.concealed`), and the system planner's `relic_aggression_bonus`. The test setup binds `NeutralRelicPort`, so older specs are unchanged.
- **Commands** (`app/command/relic/`): `ensure`, `rebuild` (start, cancel, finish job), `excavate` (`RelicExcavationPort`, now `{ player_id, relic_code, site, origin, at } → { result, copy_id }` with `blocked`), `activate` (and the `effect-end` job), `study` (study / awaken, cancel, finish job), `transfer` (and the arrival job), `capture` (theft), `world-trigger` (`on_acquire`, `held_for` jobs, reveal on trigger, announce), `apply-effects` (instant effects: resources up to the warehouse, troop toll, revealed disc + `revealWreckage`, `spawnSite` in a Chebyshev radius, awakening, `WorldEventPort.triggerStory`), `admin`, `world-port` (`RelicWorldPort`), `shared` (acquisition, dispersal, reports). Jobs: one pg-boss queue per kind (`adapter/job-queue/relic/jobs.ts`), each re-checking the copy under lock; changes of hands do not cancel jobs, they are ignored.
- **Theft**: a reserved copy in the captured city is dispersed (battle line `dispersed` with odds 0); a stolen copy keeps its cooldowns and loses its running effects; an evacuation report carries the odds too.
- **Dig sites** (049 follow-up): the consolation (plasma 500 + water 100, text « Quelqu'un est passé avant vous… », or « Vous ne pouvez pas porter cette relique. » at a surfacing site) is given once per dig site (`site.consolation_at`); the dig event's fragment still completes the story. `surfacing` sites play `evt.<chain>.<nn>.surfacing` (the dig event without fragments). Resolution now clears `site_event.site_id` when it deleted its site (a trace step done or a relic dug used to violate the foreign key).
- **Expedition rewards**: `expedition_reward_multiplier` scales every resource found (duplicate-fragment water included) before the transport cap.
- **System players**: the Reliquaire joins `SYSTEM_EXCLUDED_BUILDING_CODES`; `activateRelicPower` refuses system players (`relic:system-player`).
- **API additions** beyond the spec shapes: `RelicCopyView.relic_name`, `copy_index`, `cooldowns`, `transit.from_city_id`, `powers` (`city` is the destination while in transit); `RelicPowerView.world`; `RelicCatalogueEntry.chain.title`, `copies_total`, `starts_dormant`; `RelicDataResponse.cities` (Reliquaire level and theft protection) and `rules` (study / awaken costs, levels, scaled durations); `POST /relic/:copy_id/activate` answers `{ copy, outcome }`; cancel rebuild answers `null`; `GET /city/:city_id` `relic_production_lines` (optional); `WorldTargetIntel.relic_count`; building metadata of the Reliquaire (`max_level`, theft protection).
- **Web**: `modules/relic/{hooks,panel,copy-card,power-row,rebuild,translations,image,ws-listener,dashboard-card,map-use}`, `modules/journal/relics-tab.tsx` (« Reliques » tab, `?tab=relics`, and the relic block of chain arcs), `modules/communication/report/relic-details.tsx` (relic reports, battle relic lines; spy and expedition details extended), `modules/admin/relics/page.tsx` (`/admin/relics`, a page of the operator console rather than a table on `/admin`), `modules/building/details/metadata/reliquary`, the production breakdown « Relique » lines and the wizard « Bonus appliqués » relic line. Cell-target powers take X / Y inputs in the panel and « Utiliser une relique ici » on the map.
- **Tests**: server — `content/relics/content.spec.ts` (+ effect text snapshot), `content/exploration/content.spec.ts` (chains), `core/relic/{modifiers,theft}.spec.ts`, `app/command/relic/relic.spec.ts` (copies, rebuild, excavation, powers, world triggers, studies, theft, transfer, overview, world port; in-memory `app/test-support/relic-world.ts`), `app/command/expedition/dig.spec.ts`, `adapter/database/repository/relic.spec.ts` (migration and SQL), relic cases in `app/service.spec.ts` and `app/saga/finish/attack.spec.ts`. Web — `relic/{panel,map-use}.test`, `journal/relics-tab.test.tsx`, `communication/report/relic-details.test.tsx`, relic case in `map/cell-menu.test.ts`.
- **Exercised** on a scratch copy of the local database (`eoneom_050_check`, dropped afterwards), server on port 3100 with `GAME_TIME_SCALE=500`: `00028_relics` applied and 18 copies created (the Œil dormant); a Boussole-Mère rebuilt at a Reliquaire (reserved, second request `relic:rebuild-in-progress`, cost debited, held after the job); a Cœur de Souche dug at its chain's dig site (copy held in the origin city, chain completed, site deleted); a Prisme stolen by capturing its city (`p_theft` 0.65 with carriers, roll 0.5358, both battle reports with the relic line, two `stolen` reports); « Surcharge » activated then `relic:on-cooldown`; « Essaimage » revealed by a study and « Relevé » revealed by use (41 cells); « Couloir de vent » running and the estimate showing `relic_speed_multiplier` 1.43; the production breakdown showing the Prisme line; `down` then `up` of `00028` ran cleanly. The shared `eoneom` database was not migrated.

## Follow-ups

- **Art**: done in [`047`](../047-original-artwork/spec.md): `apps/web/public/relics/<code>.png` and `apps/web/public/buildings/reliquary.png`, in the uniqueness test.
- **Map**: the brief outline of the revealed disc after « Relevé » / « Regard »; « Choisir sur la carte » from the panel's target picker.
- **World events (053)**: done — `WorldEventPort.triggerStory` / `finish` are bound and « Résurgence » calls `RelicWorldPort`; story quests (051 §7) and story world events (051 §8) shipped with 053.
- **Jobs**: an admin reset or a change of hands does not cancel pending `relic.world-trigger` jobs (they are ignored when they fire).
- **Balance**: guardian strengths and rebuild costs are first-pass; tune with the combat simulator and play data.
- **Visual pass**: the panel, card, Journal tab and report details were checked through tests and the build only, not in a browser.

## World events ([`053`](../053-world-events/spec.md))

`WorldEventService.triggerStory` and `finish` are bound to `WorldEventPort` (« Résonance » fires `story_resonance`, « Ce qui regarde en retour » `story_gaze`, a won « Résurgence » finishes its event). « Résurgence » uses `RelicWorldPort.pickSurfacingCandidate`, `surfaceSite` (cell picked by 053, slice 050 moves it to the nearest free cell) and `endSurfacing` at the end or on cancel.

## World generation ([`055`](../055-world-generation/spec.md))

Dig and surfacing sites are placed on passable cells; area powers keep their radii on the bigger grid. A transfer lasts the cost of the fastest path between the two cities: `RelicService.transferDurationMs(distance)` = 2 500 ms per plain step (`RELIC_TRANSFER_MS_PER_STEP`, the former 10 000 ms per Manhattan cell) / speed, scaled.

## Guilds ([`056`](../056-guilds/spec.md))

Rétro-ingénierie (Savants) makes relic studies 15 % faster per level.

## Discovery ([`059`](../059-journal-discovery/spec.md))

Player decision (2026-11-29): the **Reliquaire does not exist for a player** until they have discovered something about relics, the same clue that opens the « Reliques » tab of the Journal (`JournalService.hasRelicClue`: a fragment with a `relic_hint`, any chain fragment, or a relic copy held, in transit or reserved), but without needing a visible Journal. A city whose Reliquaire is already built (level ≥ 1), under way or queued keeps it.

- **Server**, like the dormant guild buildings of [`056`](../056-guilds/spec.md): `GET /city/:id/building` marks the Reliquaire `undiscovered: true` while it is at level 0, idle and not queued and the player has no clue (`web/handler/building/discovery.ts`); starting or queueing it then answers `building:reliquary-undiscovered` (« Ce bâtiment n'est pas disponible »), checked before the requirements so they are not revealed (`app/command/building/discovery.ts`, rule `core/building/discovery.ts`, clue `app/query/journal/relic-clue.ts`, shared with `GET /journal`). The queue skips such a row.
- **Web**: `isBuildingListed` drops an `undiscovered` building, so the catalogue does not list it and `detail=building:reliquary` does not open (`BuildingPage` applies the same filter to a URL, which also covers another guild's building); the guild « Surélévation » and job building pickers leave it out without a clue (`modules/relic/discovery.ts`). The dashboard « Reliques » card, the Journal links and the dock already needed a Reliquaire or a relic.
- Tests: server `app/command/building/discovery.spec.ts`; web `building/family.test.ts`, `ui/catalogue/pages.test.tsx`, `relic/discovery.test.ts`.

## Evidence index

| Area | Paths |
| --- | --- |
| Content | `apps/server/src/content/relics/{schema,index,validate,mother_compass,strain_heart,rampart_key,first_ash_censer,ostrel_prism,varga_eye}.ts`, `content/relics/content.spec.ts` (+ snapshot), chains in `content/exploration/chains/*.ts` |
| Domain | `apps/server/src/core/relic/{type,modifiers,theft,format,service,report,error}.ts`, `core/relic/constant/rules.ts` (+ specs), `core/building/constant/{code,order,energy,max-level}.ts`, `core/building/{error,helper}.ts`, `core/pricing/constant/building.ts`, `core/requirement/constant/building.ts`, `core/combat/{combat-service.ts,type/battle-stack.ts,type/report-battle-metadata.ts}`, `core/troop/{service.ts,movement/entity.ts}`, `core/intel/type.ts`, `core/site/type.ts`, `core/expedition/type.ts`, `core/communication/value/report-type.ts`, `core/events.ts`, `core/objective/constant/feature.ts` |
| Hooks | `apps/server/src/app/service.ts`, `app/saga/finish/attack.ts`, `app/command/combat/apply-battle-outcomes.ts`, `app/command/communication/report/create-battle.ts`, `app/command/troop/movement/{create,shared}.ts`, `app/command/troop/movement/finish/spy.ts`, `app/query/troop/movement/{incoming,estimate}.ts`, `app/command/player/system/{combat-policy,storage}.ts`, `app/command/expedition/{arrive,finish,resolve}.ts`, `app/command/building/{start-upgrade,upgrade}.ts`, `app/query/{city/get,building/get,world/target-intel,communication/report/get}.ts` |
| Commands / queries | `apps/server/src/app/command/relic/{ensure,rebuild,excavate,activate,study,transfer,capture,world-trigger,apply-effects,admin,world-port,shared}.ts`, `app/query/relic/{effects,overview,view,admin}.ts` |
| Ports and adapters | `apps/server/src/app/port/{relic,relic-world,relic-excavation,world-event,job-queue}.ts`, `adapter/relic/{port,neutral,world}.ts`, `adapter/exploration/{relic-excavation,story-state}.ts`, `adapter/world-event.ts`, `adapter/factory.ts` |
| Persistence | `apps/server/src/adapter/database/migrations/00028_relics.ts`, `adapter/database/repository/{relic,report,movement,site,index}.ts`, `app/port/repository/{relic,report,generic}.ts`, `adapter/database/types.ts` |
| Jobs and boot | `apps/server/src/adapter/job-queue/relic/jobs.ts`, `adapter/job-queue/{index,job-queue,register-workers}.ts`, `index.ts` |
| HTTP / WS | `apps/server/src/web/handler/{relic/index,admin/relics/index}.ts`, `web/handler/{city/get,communication/report/get,troop/movement/estimate}.ts`, `web/router.ts`, `web/ws.ts`, `app/event-bus.ts` |
| API client | `packages/api-client/src/endpoints/relic/{shared,index}.ts`, `endpoints/admin/{relics,index}.ts`, `endpoints/{building/get,city/get,communication/report/get,troop/movement/estimate,world/targets,index}.ts`, `types/{report-relic,report-battle,report-spy,report-expedition}.ts`, `events.ts`, `index.ts` |
| Web | `apps/web/src/modules/relic/*`, `modules/journal/{relics-tab,page}.tsx`, `modules/communication/report/{relic-details,details,spy-details,expedition-details,translations}.tsx`, `modules/admin/{relics/page,layout}.tsx`, `modules/building/{details/index,details/metadata/index,details/metadata/reliquary/index,details/upgrade/index}.tsx`, `modules/building/{family,image,translations}.ts`, `modules/city/dashboard/index.tsx`, `modules/map/{cell-menu,page,drawer/targets}.tsx`, `modules/movement/send/step-summary.tsx`, `ui/production-breakdown-table.tsx`, `ui/header/resources/panel.tsx`, `modules/auth/hooks.ts`, `helpers/error-translations.ts`, `routes/{journal,admin/relics}.tsx`, `routeTree.gen.ts`, `vite.config.ts`, `tsconfig.json` |
| Art | `apps/web/public/relics/<code>.png`, `apps/web/public/buildings/reliquary.png`; resolver `apps/web/src/modules/relic/image.ts` |
| Docs | `CONTEXT.md`, [`specs/README.md`](../README.md), cross-link sections in 007, 010, 012, 014, 016, 017, 021, 024, 025, 027, 029, 030, 039, 042, 044, 047, 048, 049, 051, 052, 053, 054 |

## Assumptions (confirm on review)

| # | Assumption |
| --- | --- |
| 1 | 3 copies per relic (18 per world), tracked as pre-created rows with a state; boot adds rows for new relics. |
| 2 | **One acquisition path per relic** (data field), 3 rebuild + 3 excavation in the first release; the engine would support both on one relic later. |
| 3 | Copy reserved when a rebuild starts (never fails at the end); capture of the rebuild city loses the cost and disperses the copy. |
| 4 | Limits: one copy per relic and 3 copies per player; excess from digs → consolation, from theft → dispersal. |
| 5 | Theft only happens when the attack **captures** the city (today every attacker win on a city captures it, [`024`](../024-player-combat-pvp/spec.md)); formula `0.55 − 0.08 × Reliquaire level + 0.10 if carriers survive + relic deltas`, clamped 10–90 %. If capture rules change later (raid without capture), the same roll applies to any attacker win. |
| 6 | A relic that is not stolen is evacuated instantly to the defender's best other city; with no other city it is stolen. |
| 7 | Spy tier ≥ 3 (the resource-stock tier) reveals relics held in a city. |
| 8 | A dug relic is placed in the expedition's origin city (or nearest own city) at once, not carried by the return trip. |
| 9 | Hidden passives apply before being revealed; study reveals powers in data order; knowledge is per player and permanent. |
| 10 | Dormant copies are awakened by another relic's world effect (all held dormant copies of that relic) or by a 48 h study at Reliquaire level 5. |
| 11 | Reliquaire: max level 5 (new max-level rule), required for study (2), rebuild (3), awakening (5), not for holding. |
| 12 | Transfers take time at speed 1.0, have a 24 h cooldown and are invisible to others. |
| 13 | System players hold stolen relics with passives only, and the Ash Liturgy AI is drawn to the holder of the Encensoir through `system_aggression`. |
| 14 | `trigger_world_event` uses 053's story trigger kind `{ kind: 'relic', relic_code, power_id }` and its `WorldEventService.triggerStory({ code, relic_code, power_id, at })` entry point, reached through `WorldEventPort` (a logged no-op until 053 ships, per the build order). « Résurgence » surfacing sites allow unlimited attempts by anyone and skip the chain fragment; 053 ends them with `RelicWorldPort.endSurfacing`. |
| 15 | Relic theft on capture follows 048's corrected loot rule: a capture takes no loot, the theft roll is independent of loot and haul, and a horde win (no capture) never involves relics. |

## UI consistency (slice 067)

Relic report lines carry city links and resource icons; relic costs (study, awaken, rebuild, powers) are `ResourceList`s against the city stock and say « manque N » when short; buttons keep the cost in words in their `aria-label`.

## Fog and reconnaissance (slice 064)

Reveal powers go through `revealCells`; surfacing sites stay public on every cell. See [`064`](../064-fog-and-reconnaissance/spec.md).

## Halte, redirection et interception (slice 068)

Concealed attacks cannot be intercepted but are caught by ambushes; a redirected attack keeps `concealed`; city-scoped relic speed does not apply to a leg leaving a field cell. See [`068`](../068-halt-and-interception/spec.md).

## Occupation, milice et révolte (slice 070)

The theft roll happens at the occupation start. Copies in an occupied place have their effects and study suspended until the occupation ends. See [`070`](../070-occupation/spec.md).

## Agrandissement de la ville (slice 074)

The « 100 levels » cap mentioned in §5 is now the city's building level cap: 150 plus 50 per Agrandissement level. See [`074`](../074-city-extension/spec.md).
