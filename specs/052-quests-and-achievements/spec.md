# Slice 052 — Quests and achievements

**Status**: Implemented on `main` (slice 052): migration `00026_objectives` (`player_counter`, `player_objective`, `player_achievement`, `player.title_code`), `Factory.afterCommit` and the `ObjectiveRecorder` wired into every shipped counter source (048 collect included, battle counts through `notify` after 054's `recordBattleStats`), the idempotent evaluation (after commit, on `GET /objective`, backfill, admin), the 23-step Guide, the 24 achievements and titles, daily / weekly tasks with the daily reroll, the story quest contract with `src/content/` and `#content/*`, claims, the boot backfill after 054's, the admin routes and page, and the web panel (« Objectifs » entry, `/objectives`, dashboard strip, toasts). Slice 049, 050, 051 and 053 hooks are ports with empty defaults. See [Implementation notes](#implementation-notes).

**Index**: Quests and achievements

## Summary

An **objective engine** driven by game facts, and the « Objectifs » panel that shows it. Four kinds of objectives share one engine, one claim flow and one panel:

1. **Guide** (« Guide ») — an ordered line of 25 steps that teaches the game (build → research → recruit → explore → sites and Journal → outpost → its gatherers → carriers → transport → defend → water and trade → alliance → fight; 23 at first, [`056`](../056-guilds/spec.md) and the [outpost loop](#early-game-rebalance-the-outpost-loop) added one each), each with a resource reward. It stays the long-term onboarding: just the next useful thing to do and why. A six-bubble interface tutorial ([`066`](../066-first-steps/spec.md)) introduces the screen once and hands over to it; still no locked UI (hidden dock icons, no gated route).
2. **Achievements** (« Succès ») — 24 achievements with **bronze / argent / or** tiers, earned automatically, dated, shown on player profiles [`054`](../054-player-profiles/spec.md). Each gold tier unlocks a cosmetic **title** (« titre »).
3. **Tasks** (« Tâches ») — 3 **daily** and 3 **weekly** tasks per player, drawn from a pool among what the player can actually do, rewarded with a share of the player's own production.
4. **Story quests** (« Quêtes ») — steps of the authored exploration chains of [`049`](../049-exploration-sites-events/spec.md) / [`051`](../051-lore-and-story-content/spec.md). This slice defines the **contract** (definition shape, start, progress, reward, the ports `StoryStatePort` / `StoryGrantPort` and the entry point `startStoryQuest`); the content (`STORY_QUESTS`) lives in [`051`](../051-lore-and-story-content/spec.md).

The engine has three inputs:

- **Counters** — cumulative per-player totals (`buildings_finished`, `trades_filled`, …) incremented **inside the transaction** of the domain command that produces the fact (finish upgrade, finish research, recruitment progress, movement arrival, exchange fill, and the new facts of 048–051 and 053), stored in `player_counter`.
- **Battle record** — battle statistics (`attacks_won`, `defenses_held`, `units_destroyed`, …) are **not** stored here: they are read from [`054`](../054-player-profiles/spec.md)'s `player_battle_record`, the single source of truth for battle counts, through `BattleRecordPort`.
- **State metrics** — values read from the current game state (`building_level:research_lab`, `technology_level:architecture`, `troops_owned:scout`, `in_alliance`, `cities_owned`, …).

After the transaction commits, an evaluation pass updates the player's objectives, stores earned achievements, and pushes WebSocket events for the toasts. Because state metrics are read from the database and counters are transactional, the evaluation is **idempotent** and can be re-run at any time (on every `GET /objective`, by the admin, by the backfill).

Existing players are **backfilled** at deployment: non-battle counters are rebuilt from the data that still exists (trades, levels, troops, reports…), battle counts come from [`054`](../054-player-profiles/spec.md)'s battle record and its own backfill (there is one battle backfill, not two), achievements reached that way are stored with `backfilled = true`, and guide steps already satisfied are closed **without reward**.

System players never get counters, objectives or achievements.

Planning context: [`docs/richness-decisions.md`](../../docs/richness-decisions.md) (« Quests and achievements »). A tutorial and notifications were set aside earlier ([`docs/brainstorm.md`](../../docs/brainstorm.md)); the guide is the chosen replacement for the tutorial, and the toasts below are in-session only (no push or e-mail notification).

**Depends on**: [`007`](../007-buildings-upgrade-queue/spec.md) (building upgrades), [`008`](../008-technology-research/spec.md) (research), [`009`](../009-troops-stationary/spec.md) / [`028`](../028-command-center-shelter/spec.md) (recruitment), [`010`](../010-troop-movement-combat/spec.md) / [`045`](../045-movements-revamp/spec.md) (movements), [`011`](../011-outposts/spec.md) (outposts), [`012`](../012-communication-reports/spec.md) (reports), [`016`](../016-system-controlled-players/spec.md) (system players), [`017`](../017-realtime-websocket/spec.md) (WebSocket), [`018`](../018-app-composition-jobs/spec.md) (jobs, boot), [`021`](../021-admin-operator-tools/spec.md) (admin gate), [`024`](../024-player-combat-pvp/spec.md) / [`029`](../029-city-defenses/spec.md) (battles, defenses), [`030`](../030-intelligence/spec.md) (espionage), [`033`](../033-alliances/spec.md) (alliances, reinforcements), [`034`](../034-rankings/spec.md) (military credit split), [`035`](../035-faction-exchange/spec.md) (fills, water), [`041`](../041-app-shell-navigation/spec.md) (left column), [`042`](../042-city-dashboard/spec.md) (dashboard). Consumes facts from [`048`](../048-battle-wreckage/spec.md) battle wreckage, [`049`](../049-exploration-sites-events/spec.md) exploration sites / events / Journal, [`050`](../050-relics/spec.md) relics, [`051`](../051-lore-and-story-content/spec.md) story content, [`053`](../053-world-events/spec.md) world events, and battle counts from [`054`](../054-player-profiles/spec.md) player profiles (`BattleRecordPort`). Consumed by [`054`](../054-player-profiles/spec.md) player profiles (achievements and titles).

**Implementation order** (the seven richness slices, one migration each in this order): [`048`](../048-battle-wreckage/spec.md) (`00024_battle_wreckage`) → [`054`](../054-player-profiles/spec.md) (`00025_player_profiles`) → **052** (`00026_objectives`) → [`049`](../049-exploration-sites-events/spec.md) (`00027_exploration_sites`) → [`050`](../050-relics/spec.md) (`00028_relics`) → [`051`](../051-lore-and-story-content/spec.md) (content only, no migration) → [`053`](../053-world-events/spec.md) (`00029_world_events`). No hard dependency forces another order: every call from an earlier slice into a later one goes through a port bound to a no-op until the later slice ships. This slice comes after [`048`](../048-battle-wreckage/spec.md), whose « Récupérer » arrival it wires to `wreckage_collected` itself, and after [`054`](../054-player-profiles/spec.md), whose `player_battle_record` and finished battle backfill it reads. It comes before [`049`](../049-exploration-sites-events/spec.md), [`050`](../050-relics/spec.md), [`051`](../051-lore-and-story-content/spec.md) and 053: they call `ObjectiveRecorder.count`, `startStoryQuest` and implement `StoryStatePort` / `StoryGrantPort` when they land. Until then their counters stay at 0 (guide steps 11–12 are auto-skipped, the tasks that need them are ineligible), `StoryStatePort` is bound to an adapter answering `false` / `0`, `StoryGrantPort` to a logged no-op, and `STORY_QUESTS` is the empty array this slice creates in `#content/quests/story.ts`. This slice is the first in the order to need `apps/server/src/content/`: it creates the folder and the `#content/*` import alias in `apps/server/package.json`, which [`049`](../049-exploration-sites-events/spec.md), [`050`](../050-relics/spec.md) and [`051`](../051-lore-and-story-content/spec.md) then fill.

## Decisions (locked)

| Topic | Decision |
| --- | --- |
| **Kinds** | Guide, achievements, daily / weekly tasks, story quests — one engine, one table of player objectives, one claim flow, one panel. World event rewards ([`053`](../053-world-events/spec.md)) reuse the claim flow as a fifth, technical kind `reward`. |
| **Inputs** | Transactional **counters** (one row per player and counter code, non-battle facts) + the **battle record** of [`054`](../054-player-profiles/spec.md) for every battle count (read through `BattleRecordPort`) + **state metrics** read on evaluation. No event log table. |
| **Evaluation** | After commit (on `objective:progressed`), on every `GET /objective`, by the backfill and by the admin « Recalculer ». Idempotent. |
| **Guide** | 25 ordered steps, **one active step** at a time; a step whose condition is already true completes as soon as it becomes active. Reward on **claim**. Social / optional steps can be **skipped** (no reward). |
| **Achievements** | 24 codes, tiers `bronze` / `silver` / `gold` (FR « Bronze », « Argent », « Or »), a few single-tier. **Earned automatically**, no resource reward. Each **gold** tier unlocks a **title**. |
| **Privacy** | Achievements that would reveal relics or Journal progress are **private**: shown to their owner only, never on public profiles (richness decisions: relics and Journal progress are not shown). |
| **Tasks** | 3 daily + 3 weekly per player, drawn deterministically from the eligible pool; **1 free reroll per day** (daily tasks only). Rewards = **30 min** (daily) / **4 h** (weekly) of the player's own production, fixed at assignment. |
| **Resets** | **Real time**, `Europe/Paris`: daily at **04:00**, weekly on **Monday 04:00**. Not scaled by `GAME_TIME_SCALE`. Unclaimed completed tasks **expire** at the reset. |
| **Story quests** | Contract only. Definitions are data files authored in [`051`](../051-lore-and-story-content/spec.md); [`049`](../049-exploration-sites-events/spec.md) starts them, the engine tracks and rewards them. |
| **Claim** | Button « Récupérer » with a target city (current city by default). Resources are credited with refund semantics (no warehouse cap check), like deliveries. |
| **Backfill** | Non-battle counters rebuilt from existing data; battle counts are [`054`](../054-player-profiles/spec.md)'s, whose backfill must be done first; achievements reached are stored with `backfilled = true` and `earned_at` = backfill time; guide steps already satisfied close **without reward**. |
| **System players** | Excluded everywhere (no counters, no rows, 403 on endpoints that a system player can never call anyway). |
| **Panel** | Left column empire entry « Objectifs » with a claimable-count badge → page `/objectives`; a compact « Objectifs » strip at the top of the city and outpost dashboards. |

## Engine

### Counters

Table `player_counter (player_id, code, value, updated_at)`, primary key `(player_id, code)`. `value` is a `bigint`, never decreases.

A new port `ObjectiveRecorder` (`app/port/objective-recorder.ts`, adapter in `adapter/objective/recorder.ts`) exposes:

```ts
interface ObjectiveRecorder {
  /** Inside the current transaction. Ignores system players and non-positive deltas. Writes `player_counter`. */
  count(args: { player_id: string; counter: StoredCounterCode; delta?: number }): Promise<void>
  /** Inside the current transaction, for counts stored elsewhere (the battle record of 054): no write, only the after-commit event. */
  notify(args: { player_id: string; deltas: { counter: BattleCounterCode; delta: number }[] }): Promise<void>
}
```

- Writes `INSERT … ON CONFLICT (player_id, code) DO UPDATE SET value = player_counter.value + excluded.value`.
- System players are skipped with one cached lookup per player id (`player.system_controlled` never changes, [`016`](../016-system-controlled-players/spec.md)).
- `CounterCode = StoredCounterCode | BattleCounterCode`. `BattleCounterCode` is the set read from [`054`](../054-player-profiles/spec.md): `attacks_won`, `attacks_lost`, `attacks_drawn`, `defenses_held`, `defenses_lost`, `units_destroyed`, `units_lost`, `loot_taken`, `cities_captured`, and `battles_fought` (derived: attacks won + lost + drawn + defenses held + lost).
- The recorder buffers the deltas of the current transaction (from `count` and `notify`) and registers an **after-commit** hook that emits `AppEvent.ObjectiveProgressed` `{ player_id, deltas: { counter, delta }[] }` once per player. This needs a small addition to `Factory.runInTransaction`: `Factory.afterCommit(fn)` (callbacks run in order after a successful commit, dropped on rollback). A command retried after a rollback therefore never counts twice.

### State metrics

Read on evaluation by `ObjectiveStateQuery` (`app/query/objective/state.ts`), **one query per metric family**, only for the families the player's open objectives need:

| Metric | Value |
| --- | --- |
| `building_level:<building_code>` | Highest finished level of that building over the player's cities. |
| `technology_level:<technology_code>` | Player's level. |
| `troops_owned:<role>` | Units of that role ([`009`](../009-troops-stationary/spec.md) `TroopRole`: `scout`, `founder`, `carrier`, `cultivator`, `salvager`, `combat`) owned by the player: stationed, in movement or reinforcing. |
| `cities_owned`, `outposts_owned` | Counts. |
| `in_alliance` | 1 when the player is an alliance member ([`033`](../033-alliances/spec.md)), else 0. |
| `story:has_fragment:<fragment_id>` | 1 when the player owns that Journal fragment, else 0 ([`049`](../049-exploration-sites-events/spec.md) `StoryStatePort.hasFragment`). |
| `story:site_visited:<site_code>` | 1 when the player has visited that site, else 0: a public site type (`bunker`…) or a chain site `<chain_id>.<step>` ([`049`](../049-exploration-sites-events/spec.md) `StoryStatePort.hasVisitedSite`). |
| `story:fragment_count:<arc>` | Number of fragments of that Journal arc the player owns ([`049`](../049-exploration-sites-events/spec.md) `StoryStatePort.fragmentCount`), used by [`051`](../051-lore-and-story-content/spec.md)'s lore quests (`story:fragment_count:before` ≥ 4…). |
| `story:holds_relic:<relic_code>` | 1 when the player holds a copy of that relic (`held` or `in_transit`), else 0 ([`050`](../050-relics/spec.md) `StoryStatePort.holdsRelic`). |

```ts
// app/port/story-state.ts — implemented by 049 (Journal, sites) and 050 (relics) when they land; stub answers false / 0 before.
interface StoryStatePort {
  hasFragment(args: { player_id: string; fragment_id: string }): Promise<boolean>
  hasVisitedSite(args: { player_id: string; site_code: string }): Promise<boolean>
  fragmentCount(args: { player_id: string; arc: string }): Promise<number>
  holdsRelic(args: { player_id: string; relic_code: string }): Promise<boolean>
}
```

Roles (not troop codes) keep every objective valid for every playable faction ([`036`](../036-faction-symbiosis/spec.md), [`037`](../037-faction-bastion-order/spec.md), [`039`](../039-confederation-identity/spec.md)).

### Trigger catalogue

Every **stored** counter below is incremented by `ObjectiveRecorder.count` in the transaction of the listed command. **Battle counters** are not incremented here: [`054`](../054-player-profiles/spec.md) writes them to `player_battle_record` in `applyBattleOutcomes`, and this slice only adds `ObjectiveRecorder.notify` with those deltas right after `recordBattleStats`, in the same transaction, so the evaluation runs after commit. Return trips (`is_return`, [`045`](../045-movements-revamp/spec.md)), cancellations and automatic system convoys never count unless stated.

| Counter | Delta | Incremented in | Existing event nearby |
| --- | --- | --- | --- |
| `buildings_finished` | 1 per level | `finishBuildingUpgrade` (`app/command/building/finish-upgrade.ts`), only when the level actually advances (not the « already finished » branch) | `building:upgrade-finished` |
| `research_finished` | 1 per level | `finishTechnologyResearch` (`app/command/technology/finish-research.ts`) | `technology:research-finished` |
| `troops_recruited` | units finished | `progressTroopRecruitment` (`app/command/troop/progress-recruit.ts`), per unit batch it adds to the stack | `troop:recruitment-updated` |
| `defenses_built` | units finished | `progressDefenseBuild` (`app/command/defense/progress-build.ts`) | `defense:build-updated` |
| `explorations_finished` | 1 | `sagaFinishExplore` (outbound arrival) | `troop:movement-finished` |
| `outposts_founded` | 1 | `sagaFinishBase` when `is_outpost_created` | `outpost:created` |
| `cities_founded` | 1 | `citySettle` (`app/command/city/settle.ts`) | — |
| `transports_delivered` / `resources_transported` | 1 / Σ plastic + mushroom + plasma + water delivered | `sagaFinishTransport` (outbound delivery only) | `troop:movement-finished` |
| `spy_missions` | 1 when a report is produced (not on a failed mission) | `sagaFinishSpy` ([`030`](../030-intelligence/spec.md)) | — |
| `reinforcements_arrived` | 1 | `sagaFinishReinforce` (owner of the troops) | `reinforcement:arrived` |
| `attacks_won` / `attacks_lost` / `attacks_drawn`, `defenses_held` / `defenses_lost`, `units_destroyed`, `units_lost`, `loot_taken`, `cities_captured` | **Battle record** ([`054`](../054-player-profiles/spec.md) « Battle record »: definitions, reinforcement owners and draws as there) | **Read** through `BattleRecordPort`; [`054`](../054-player-profiles/spec.md)'s `recordBattleStats` in `applyBattleOutcomes` (`app/command/combat/apply-battle-outcomes.ts`), then `ObjectiveRecorder.notify` | `battle:finished` |
| `battles_fought` | Derived from the battle record | Read | — |
| `trades_filled` | 1 per fill and party | exchange fill (`app/command/exchange/shared.ts`) ([`035`](../035-faction-exchange/spec.md)) | `exchange:filled` |
| `water_earned` | water received by the seller per fill | same | — |
| `wreckage_collected` | Σ resources collected | [`048`](../048-battle-wreckage/spec.md) « Récupérer » movement arrival (`finishTroopCollectMovement`, remote and local pickup); this slice adds the call, since [`048`](../048-battle-wreckage/spec.md) ships first | [`048`](../048-battle-wreckage/spec.md) |
| `sites_explored` | 1 | [`049`](../049-exploration-sites-events/spec.md) arrival of an exploration at a « Site d'intérêt » | [`049`](../049-exploration-sites-events/spec.md) |
| `site_events_resolved` | 1 | [`049`](../049-exploration-sites-events/spec.md) choice resolved on a site event | [`049`](../049-exploration-sites-events/spec.md) |
| `fragments_found` | 1 per new fragment | [`049`](../049-exploration-sites-events/spec.md) fragment added to the Journal | [`049`](../049-exploration-sites-events/spec.md) |
| `story_chains_completed` | 1 | [`049`](../049-exploration-sites-events/spec.md) `chain_progress` becomes `completed` (last fragment owned for a rebuild chain, relic dug for an excavation chain); not counted by this slice's claim flow | [`049`](../049-exploration-sites-events/spec.md) |
| `relics_obtained` | 1 | [`050`](../050-relics/spec.md) relic rebuilt or dug up or stolen | [`050`](../050-relics/spec.md) |
| `relic_powers_used` | 1 | [`050`](../050-relics/spec.md) successful activation of an `active` or `on_activate` world power | [`050`](../050-relics/spec.md) |
| `horde_waves_repelled` | 1 per horde battle held (defender win or draw) in one of the player's cities | [`053`](../053-world-events/spec.md) horde battle outcome, `ObjectiveRecorder.count` in the same transaction. A world event counter, kept in `player_counter`: not a battle record statistic (no horde existed before 053, nothing to backfill) | `battle:finished` |
| `world_events_participated` | 1 per world event | [`053`](../053-world-events/spec.md) the player becomes a participant (first horde battle or first caravan sale of that event) | — |
| `caravan_sales` | 1 per sale | [`053`](../053-world-events/spec.md) caravan sale | — |
| `daily_tasks_claimed` / `weekly_tasks_claimed` | 1 | claim command of this slice | — |

[`049`](../049-exploration-sites-events/spec.md)–[`050`](../050-relics/spec.md) and [`053`](../053-world-events/spec.md) only have to call `ObjectiveRecorder.count` with the codes above ([`048`](../048-battle-wreckage/spec.md)'s call is added by this slice); [`053`](../053-world-events/spec.md)'s `server_counter` story triggers sum `player_counter` codes only; if one of them ships later, the objectives that depend on its counters are simply never eligible (tasks) or show « Bientôt disponible » (guide steps are skipped automatically, see below).

### Conditions

An objective condition is data:

```ts
type ObjectiveCondition =
  | { kind: 'counter'; counter: CounterCode; target: number }        // absolute value (guide, achievements, story); stored or battle code
  | { kind: 'counter_delta'; counter: CounterCode; target: number }  // value − baseline (tasks)
  | { kind: 'state'; metric: StateMetric; target: number }           // metric ≥ target
  | { kind: 'all'; conditions: ObjectiveCondition[] }
  | { kind: 'any'; conditions: ObjectiveCondition[] }
```

`progress` shown to the player is `min(current, target) / target` for single conditions; `all` shows the number of satisfied sub-conditions.

### Evaluation

`evaluatePlayerObjectives({ player_id, at, deltas? })` (`app/command/objective/evaluate.ts`), one transaction:

1. **Ensure period tasks** (see Tasks): if the player has no daily (weekly) rows for the current period, draw them now. When `deltas` are given, the baseline of a new task is `counter value − delta` so the fact that triggered the evaluation counts.
2. **Load** open objectives (`status = 'active'`), stored counters, the battle record (`BattleRecordPort.get`, only when a referenced counter is a battle code), and only the state metrics they reference.
3. **Complete**: each active objective whose condition holds → `status = 'completed'`, `completed_at = at` (conditional update `WHERE status = 'active'`).
4. **Guide advance**: when the active guide step is claimed or skipped, the next step becomes active and is evaluated in the same pass (so a chain of already-satisfied steps opens one after another, each waiting for its own claim).
5. **Achievements**: for each achievement whose counter or metric crossed a threshold, insert `player_achievement (player_id, code, tier, earned_at)` `ON CONFLICT DO NOTHING`. Several tiers can be earned at once.
6. **After commit**: emit `objective:completed` once per newly completed objective or earned tier, and `objective:updated` once per pass with changes.

Triggers:

| Trigger | Notes |
| --- | --- |
| `AppEvent.ObjectiveProgressed` listener (registered in `index.ts` next to the WS layer) | Runs `evaluatePlayerObjectives` with the deltas. Errors are logged, never thrown back into the domain command (it already committed). |
| `AppEvent.AllianceJoined` / `AllianceLeft` | Re-evaluates (`in_alliance` is a state metric without counter). |
| `GET /objective` | Evaluates before reading (self-heals any lost listener run). |
| Backfill and admin « Recalculer » | Same function. |

Concurrent evaluations of one player are serialized with `SELECT … FOR UPDATE` on the player's `player_counter` row `meta:evaluation` (created on first use).

## 1. Guide (« Guide »)

### Rules

- One step `active` at a time; the line starts at step 1 at signup (row created by the player bootstrap, [`002`](../002-player-session-auth/spec.md)) or on first evaluation.
- A step completes when its condition holds, **even if it was already true** when it became active (« Déjà accompli ! » label in the panel).
- Claiming the reward opens the next step. A completed step must be claimed before the next one opens: the claim is the beat that tells the player what comes next.
- **Skippable** steps (marked ↷) show « Passer cette étape » after the step has been active for **30 minutes**; skipping closes it with `status = 'skipped'` and no reward.
- A step whose feature has not shipped (049 for steps 11–12) is skipped automatically with `status = 'skipped'` and no row shown.
- Finishing the line (all steps claimed or skipped) earns the single-tier achievement `guide_complete`.

### Steps

Building and technology conditions are `state` metrics (highest level over the player's cities); « units » are `troops_owned:<role>`; `outposts_worked` and `in_guild` are state metrics too; the others are `counter` conditions (absolute value since signup).

| # | Code | FR title | Condition | Hint shown (FR, abridged) | Reward (plastique / champignon / plasma / eau) |
| --- | --- | --- | --- | --- | --- |
| 1 | `guide_recycling` | « Relancer le recyclage » | `recycling_plant` ≥ 2 | « L'usine de recyclage produit le plastique. » | 300 / 200 / — / — |
| 2 | `guide_farm` | « Cultiver » | `mushroom_farm` ≥ 2 | « La champignonnière nourrit la colonie. » | 200 / 300 / — / — |
| 3 | `guide_energy` | « Rétablir le courant » | `solar_panel` ≥ 2 | « Sans énergie, la production ralentit. » | 300 / 300 / — / — |
| 4 | `guide_storage` | « Mettre à l'abri » | `plastic_warehouse` ≥ 1 **and** `mushroom_warehouse` ≥ 1 | « Les entrepôts fixent votre stock maximal. » | 400 / 400 / — / — |
| 5 | `guide_lab` | « Rouvrir le laboratoire » | `research_lab` ≥ 1 | « Le laboratoire débloque les technologies. » | 500 / 500 / — / — |
| 6 | `guide_architecture` | « Première recherche » | `architecture` ≥ 1 | « Lancez une recherche depuis Technologies. » | 600 / 600 / — / — |
| 7 | `guide_architecture_2` | « Plans de reconstruction » | `architecture` ≥ 2 | « Architecture 2 débloque l'usine de clonage. » | 800 / 800 / — / — |
| 8 | `guide_cloning` | « L'usine de clonage » | `cloning_factory` ≥ 1 | « L'usine de clonage forme vos unités. » | 1 000 / 1 000 / — / — |
| 9 | `guide_scouts` | « Premiers éclaireurs » | 3 units of role `scout` | « Recrutez des éclaireurs depuis Troupes. » | 800 / 800 / — / — |
| 10 | `guide_explore` | « Explorer les environs » | `explorations_finished` ≥ 1 | « Envoyez un éclaireur depuis la carte : Explorer. » | 1 000 / 1 000 / — / — |
| 11 | `guide_site` | « Un site d'intérêt » [`049`](../049-exploration-sites-events/spec.md) | `site_events_resolved` ≥ 1 | « Les sites d'intérêt cachent des histoires. » | 1 200 / 1 200 / — / — |
| 12 | `guide_journal` | « Le Journal » [`049`](../049-exploration-sites-events/spec.md) | `fragments_found` ≥ 1 | « Chaque fragment rejoint votre Journal. » | 1 200 / 1 200 / — / — |
| 13 | `guide_outpost` | « Un avant-poste » | `outposts_founded` ≥ 1 | « Établir un avant-poste sur une case riche ; n'importe quelle unité suffit. » | 1 500 / 1 500 / — / — |
| 14 | `guide_outpost_work` | « Faire travailler l'avant-poste » | `outposts_worked` ≥ 1 (a permanent outpost with a cultivator or salvager stationed on it) | « Rendez-le permanent, stationnez-y des cultivateurs ou des récupérateurs. » | 1 500 / 1 500 / — / — |
| 15 | `guide_carriers` | « Transporteurs » | 2 units of role `carrier` | « La récolte reste à l'avant-poste : recrutez 2 transporteurs. » | 1 500 / 1 500 / — / — |
| 16 | `guide_transport` | « Ravitailler la ville » | `transports_delivered` ≥ 1 | « Depuis l'avant-poste, renvoyez la récolte à la ville (Transporter). » | 2 000 / 2 000 / — / — |
| 17 | `guide_command_center` | « Centre de commandement » | `command_center` ≥ 1 | « Plus de mouvements simultanés. » | 2 000 / 2 000 / — / — |
| 18 | `guide_guild` ↷ | « Choisir une guilde » [`056`](../056-guilds/spec.md) | `in_guild` ≥ 1 | « Un métier : un bonus permanent, des exclusivités et des commandes. » | 2 000 / 2 000 / — / 200 |
| 19 | `guide_wall` | « L'Enceinte » | `city_wall` ≥ 1 | « L'Enceinte accueille vos défenses. » | 2 000 / 2 000 / 50 / — |
| 20 | `guide_water` | « Eau pure » | `water_purifier` ≥ 1 | « L'eau pure est la monnaie de la Bourse. » | 2 500 / 2 500 / — / 50 |
| 21 | `guide_trading_post` | « Comptoir d'échange » | `trading_post` ≥ 1 | « Le comptoir ouvre la Bourse de votre faction. » | 2 500 / 2 500 / — / 100 |
| 22 | `guide_trade` ↷ | « Premier échange » | `trades_filled` ≥ 1 | « Achetez ou vendez un lot à la Bourse. » | 3 000 / 3 000 / — / 150 |
| 23 | `guide_alliance` ↷ | « Rejoindre une alliance » | `in_alliance` ≥ 1 | « Seul, on tient moins longtemps. » | 3 000 / 3 000 / — / 200 |
| 24 | `guide_garrison` | « Une garnison » | 10 units of role `combat` | « Une ville sans garnison est une proie. » | 3 000 / 3 000 / 100 / — |
| 25 | `guide_victory` ↷ | « Première victoire » | `attacks_won` ≥ 1 **or** `defenses_held` ≥ 1 | « Espionnez une base système, puis attaquez. » | 4 000 / 4 000 / 200 / 200 |

Constant `GUIDE_STEPS` in `core/objective/constant/guide.ts`; French titles and hints in `apps/web/src/modules/objective/translations.ts`. Each hint carries an optional link (route + params) to the page where the action happens (« Bâtiments », « Technologies », « Troupes », « Carte », « Bourse », « Alliance »).

## 2. Achievements (« Succès »)

### Catalogue

`threshold` values are for bronze / argent / or. **Private** achievements (🔒) are visible to their owner only (relics and Journal progress stay hidden from others).

| Code | FR name (= gold title) | Measure | Bronze | Argent | Or | Visibility |
| --- | --- | --- | ---: | ---: | ---: | --- |
| `builder` | « Bâtisseur » | `buildings_finished` | 50 | 500 | 2 500 | public |
| `scholar` | « Érudit » | `research_finished` | 10 | 75 | 250 | public |
| `recruiter` | « Recruteur » | `troops_recruited` | 100 | 2 000 | 20 000 | public |
| `fortifier` | « Bâtisseur de remparts » | `defenses_built` | 25 | 500 | 5 000 | public |
| `pathfinder` | « Éclaireur » | `explorations_finished` | 10 | 100 | 500 | public |
| `site_seeker` | « Fouilleur » | `sites_explored` [`049`](../049-exploration-sites-events/spec.md) | 5 | 50 | 250 | public |
| `archivist` | « Archiviste » | `fragments_found` [`049`](../049-exploration-sites-events/spec.md) | 5 | 20 | 50 | 🔒 private |
| `storyteller` | « Chroniqueur » | `story_chains_completed` [`051`](../051-lore-and-story-content/spec.md) | 1 | 3 | 6 | 🔒 private |
| `relic_bearer` | « Porteur de vestiges » | `relics_obtained` [`050`](../050-relics/spec.md) | 1 | 3 | 6 | 🔒 private |
| `founder` | « Fondateur » | `cities_founded` | 1 | 3 | 7 | public |
| `pioneer` | « Pionnier » | `outposts_founded` | 5 | 25 | 100 | public |
| `convoy` | « Convoyeur » | `resources_transported` | 100 000 | 2 000 000 | 20 000 000 | public |
| `trader` | « Négociant » | `trades_filled` | 10 | 100 | 1 000 | public |
| `water_baron` | « Baron de l'eau » | `water_earned` | 10 000 | 200 000 | 2 000 000 | public |
| `conqueror` | « Conquérant » | `attacks_won` (battle record, 054) | 10 | 100 | 1 000 | public |
| `bulwark` | « Inébranlable » | `defenses_held` (battle record, 054) | 5 | 50 | 500 | public |
| `scourge` | « Fléau » | `units_destroyed` (battle record, 054) | 1 000 | 25 000 | 250 000 | public |
| `city_taker` | « Preneur de villes » | `cities_captured` (battle record, 054) | 1 | 5 | 20 | public |
| `shadow` | « Ombre » | `spy_missions` | 10 | 100 | 500 | public |
| `brother_in_arms` | « Frère d'armes » | `reinforcements_arrived` | 5 | 50 | 250 | public |
| `ash_watcher` | « Veilleur des cendres » | `horde_waves_repelled` ([`053`](../053-world-events/spec.md)) | 5 | 30 | 100 | public |
| `salvager` | « Ferrailleur » | `wreckage_collected` [`048`](../048-battle-wreckage/spec.md) | 10 000 | 250 000 | 2 500 000 | public |
| `assiduous` | « Assidu » | `daily_tasks_claimed` | 30 | 150 | 500 | public |
| `guide_complete` | « Diplômé des ruines » | guide line finished | — | — | single tier `gold` | public |

Constant `ACHIEVEMENTS: Record<AchievementCode, { measure: ObjectiveCondition source; thresholds: Partial<Record<AchievementTier, number>>; visibility: 'public' | 'private' }>` in `core/objective/constant/achievement.ts`, re-exported by `packages/api-client` (like `TROOP_RECRUIT_QUEUE_LIMIT`) so the web and [`054`](../054-player-profiles/spec.md) render names, thresholds and progress without an extra request.

### Titles

- A gold tier unlocks the title of that achievement (its FR name). Private achievements unlock a title too; choosing it shows only the title text, never the achievement's progress.
- The player picks **one** active title or none: `PUT /player/title` `{ achievement_code: AchievementCode | null }`. Rejected with **`objective:title-locked`** when the gold tier is not earned.
- Stored in `player.title_code` (nullable). Displayed by [`054`](../054-player-profiles/spec.md) next to the name on the profile; this slice shows it in the « Succès » tab only.

### Data contract for [`054`](../054-player-profiles/spec.md)

```ts
export type AchievementTier = 'bronze' | 'silver' | 'gold'

/** One row per earned (code, tier); public endpoint omits private codes. */
export interface PlayerAchievementView {
  code: AchievementCode
  tier: AchievementTier
  /** Epoch ms. For backfilled rows: the backfill time. */
  earned_at: number
  /** Earned by the deployment backfill: the profile shows « avant le <date> ». */
  backfilled: boolean
}

// GET /player/:player_id/achievement   (auth; any human player id; 404 player:not-found, system player → empty list)
export interface PlayerAchievementListResponse {
  player_id: string
  title_code: AchievementCode | null
  achievements: PlayerAchievementView[]   // public codes only, ordered by earned_at desc
}
```

- [`054`](../054-player-profiles/spec.md) shows each code once at its highest tier with its date, and lists every earned tier in a popover.
- Ordering, catalogue and FR names come from `ACHIEVEMENTS` and the web translations. The query behind the endpoint, `listPublicAchievements({ player_id }) → { title_code, achievements }` (`app/query/objective/public-achievements.ts`), is what [`054`](../054-player-profiles/spec.md) embeds in its profile response through its `PlayerAchievementPort`; 054 needs no other endpoint.
- The owner's own view (`GET /objective/achievement`) adds private codes and progress (below).

## 3. Tasks (« Tâches »)

### Periods

| Period | Key | Starts | Ends |
| --- | --- | --- | --- |
| Daily | `d:2026-11-27` | 04:00 `Europe/Paris` | next day 04:00 |
| Weekly | `w:2026-W48` (ISO week of the Monday) | Monday 04:00 `Europe/Paris` | next Monday 04:00 |

Real time, so tasks follow the player's day rather than the game's pace; `GAME_TIME_SCALE` ([`022`](../022-timing-and-resources/spec.md)) does not change resets. Helper `objectivePeriod({ at, kind })` in `core/objective/period.ts` (DST-safe, uses `Intl` with the `Europe/Paris` zone).

### Draw

- On the first evaluation in a period (any counter delta or any `GET /objective`), draw **3 daily** (and **3 weekly** at the start of a week) **distinct** tasks from the eligible pool.
- Deterministic: seeded PRNG with `hash(player_id + period_key + reroll_index)`; tests can predict the draw.
- **Eligible** = the eligibility rule below holds at draw time. If fewer than 3 are eligible, draw fewer (a new player can get only « Chantiers »).
- The baseline of each task is the counter value at draw time (minus the triggering delta, see Evaluation); for battle codes, the value read through `BattleRecordPort`.
- **Reroll**: `POST /objective/task/reroll` `{ objective_id }` on an `active` daily task, **once per daily period** (`objective:reroll-used` after that; `objective:not-rerollable` on weekly or completed tasks). The replacement is drawn among eligible tasks not already shown today.
- At the reset, rows of the previous period with `status in ('active', 'completed')` become `expired` (done lazily by the next draw). The panel warns « Expire dans 2 h » on completed, unclaimed tasks during the last 4 hours.

### Pool

| Code | FR title | Counter | Daily | Weekly | Eligible when |
| --- | --- | --- | ---: | ---: | --- |
| `task_build` | « Chantiers » | `buildings_finished` | 3 | 15 | always |
| `task_research` | « Recherches » | `research_finished` | 1 | 5 | `research_lab` ≥ 1 |
| `task_recruit` | « Recrutement » | `troops_recruited` | 20 | 150 | `cloning_factory` ≥ 1 |
| `task_fortify` | « Fortifier » | `defenses_built` | 5 | 40 | `city_wall` ≥ 1 and `fortification` ≥ 1 |
| `task_explore` | « Reconnaissance » | `explorations_finished` | 2 | 10 | owns a `scout` unit |
| `task_sites` | « Fouilles » [`049`](../049-exploration-sites-events/spec.md) | `sites_explored` | 1 | 5 | owns a `scout` unit, [`049`](../049-exploration-sites-events/spec.md) shipped |
| `task_transport` | « Logistique » | `transports_delivered` | 2 | 10 | owns a `carrier` unit |
| `task_trade` | « Commerce » | `trades_filled` | 1 | 5 | `trading_post` ≥ 1 |
| `task_spy` | « Renseignement » | `spy_missions` | 1 | 5 | `espionage` ≥ 1 |
| `task_raid` | « Raid » | `attacks_won` (battle record) | 1 | 5 | owns ≥ 10 `combat` units |
| `task_loot` | « Butin » | `loot_taken` (battle record) | 5 000 | 50 000 | owns ≥ 10 `combat` units and a `carrier` |
| `task_solidarity` | « Solidarité » | `reinforcements_arrived` | 1 | 3 | `in_alliance` |
| `task_salvage` | « Récupération » [`048`](../048-battle-wreckage/spec.md) | `wreckage_collected` | 5 000 | 50 000 | owns a `carrier` unit, [`048`](../048-battle-wreckage/spec.md) shipped |

Constant `TASK_POOL` in `core/objective/constant/task.ts`.

### Rewards

Fixed at draw time and stored on the row (`reward_json`), so the shown reward never changes:

```
hourly_r = Σ over the player's cities and outposts of earnings_per_second_r × 3600   (r = plastic, mushroom, plasma, water)
daily reward_r  = max(minimum_r, round(hourly_r × 0.5))
weekly reward_r = max(minimum_r × 4, round(hourly_r × 4))
minimum = { plastic: 500, mushroom: 500, plasma: 0, water: 0 }
```

Earnings come from `AppService.getCityEarningsBySecond` / `getOutpostEarningsBySecond` (energy ratio, technologies and faction included). A world event production modifier ([`053`](../053-world-events/spec.md)) is **ignored** here (base earnings), so a storm does not shrink rewards.

## 4. Story quests (« Quêtes ») — contract

Content (titles, texts, chain order, rewards) is authored in [`051`](../051-lore-and-story-content/spec.md) as data files in the repo. This slice only fixes the shapes the engine needs.

### Definition (authored in 051)

```ts
export interface StoryQuestDefinition {
  code: string                    // unique, e.g. 'chain_mother_compass_02'
  chain_code: string              // groups steps; e.g. 'chain_mother_compass'
  order: number                   // 1-based position in the chain
  condition: ObjectiveCondition   // usually { kind: 'state', metric: 'story:has_fragment:<fragment_id>', target: 1 }
                                  // or 'story:site_visited:<site_code>' / 'story:holds_relic:<relic_code>' / 'story:fragment_count:<arc>' (target = count)
  reward: {
    resources?: Partial<Resource>
    /** Granted on claim by (049): e.g. the next fragment; opaque to this slice. */
    grants?: { kind: 'fragment' | 'site_reveal'; code: string }[]
  }
  /** Last step of its chain: once claimed, the chain shows as finished in « Quêtes ». (`story_chains_completed` is counted by 049 when the Journal chain completes, not here.) */
  is_final: boolean
}
```

- The type lives in `core/objective/type/story-quest.ts`. [`051`](../051-lore-and-story-content/spec.md) exports `STORY_QUESTS: StoryQuestDefinition[]` from `#content/quests/story` (this slice creates the file with an empty array); this slice validates it at boot (unique codes, contiguous `order` per chain, known metrics) and fails fast otherwise.
- Titles and texts are looked up by `code` in [`051`](../051-lore-and-story-content/spec.md)'s French text file `#content/quests/story-texts` **on the server** and sent in `ObjectiveView.story` (the web never imports server content).

### Lifecycle

| Step | Who | What |
| --- | --- | --- |
| Start | [`049`](../049-exploration-sites-events/spec.md) when a chain starts (fragment 1 granted: `order` 1 of `chain_<chain_id>`) and when the first fragment of a lore arc is found (`order` 1 of `lore_<arc>`); [`051`](../051-lore-and-story-content/spec.md) story events through [`053`](../053-world-events/spec.md) (`start_story_quest_for_all`) | `startStoryQuest({ player_id, quest_code, at })` (`app/command/objective/start-story-quest.ts`, called inside the caller's transaction) inserts an `active` row (idempotent on `(player_id, 'story', code)`). Starting step `n` of a chain requires step `n − 1` claimed; otherwise `objective:story-out-of-order` (programming error, logged). |
| Progress | Engine | Evaluated like any objective; the `story:*` metrics come from `StoryStatePort` (implemented by [`049`](../049-exploration-sites-events/spec.md) for `hasFragment`, `hasVisitedSite`, `fragmentCount` and by [`050`](../050-relics/spec.md) for `holdsRelic`). |
| Complete | Engine | `completed` + toast. |
| Claim | Player | Resources credited; `grants` passed to `StoryGrantPort.grant({ player_id, grants })` (`app/port/story-grant.ts`, implemented by [`049`](../049-exploration-sites-events/spec.md)) in the same transaction; next step started automatically when the definition's chain has one. |

Story quests never expire. Relic- and Journal-related story quests are private like everything in the « Quêtes » tab.

## Claiming

`POST /objective/claim` `{ objective_id: string, city_id: string }` → `{ objective: ObjectiveView, credited: Resource }`

| Check | Error |
| --- | --- |
| Row exists and belongs to the caller | `objective:not-found` |
| `status = 'completed'` | `objective:not-claimable` (active, already claimed, expired, skipped) |
| `city_id` owned by the caller | `city:not-owner` |

- Credits `reward_json` to the city's stock with `stock.refund` (no warehouse cap, same as deliveries, [`035`](../035-faction-exchange/spec.md)); then `status = 'claimed'`, `claimed_at`. Conditional update `WHERE status = 'completed'` makes double clicks harmless.
- Guide claim opens the next step and evaluates it in the same transaction. Task claims count `daily_tasks_claimed` / `weekly_tasks_claimed`.
- Achievements are never claimed (no resources).
- `reward` rows from [`053`](../053-world-events/spec.md) are claimed the same way; they expire after **14 days** (`expires_at`).
- `POST /objective/claim-all` `{ city_id }` claims every completed **task and `reward` row** (never guide steps nor story quests: they keep their one-by-one rhythm). Response `{ claimed: number, credited: Resource }`.

`POST /objective/skip` `{ objective_id }` — guide steps marked skippable, active for ≥ 30 min; `objective:not-skippable` otherwise.

## API

All routes require auth and a human player; shapes in `packages/api-client/src/endpoints/objective/`.

```ts
export type ObjectiveKind = 'guide' | 'daily' | 'weekly' | 'story' | 'reward'
export type ObjectiveStatus = 'active' | 'completed' | 'claimed' | 'skipped' | 'expired'

export interface ObjectiveView {
  id: string
  kind: ObjectiveKind
  code: string                        // guide step / task / story quest code; reward: world event code
  status: ObjectiveStatus
  progress: { current: number; target: number }   // `all` conditions: satisfied / total
  reward: Partial<Resource>
  skippable_at: number | null         // guide only
  expires_at: number | null           // tasks: period end; reward rows: +14 days
  /** Guide: 1-based step index and total; story: chain code and order. */
  position: { index: number; total: number } | null
  chain_code: string | null
  completed_at: number | null
  claimed_at: number | null
  /** `reward` rows only: the world event they come from (053). */
  world_event_id: string | null
  /** `story` rows only: French title and text from (051)'s server content, looked up by `code`. */
  story: { title: string; text: string } | null
}

// GET /objective
export interface ObjectiveOverviewResponse {
  guide: { current: ObjectiveView | null; done: number; total: number; finished: boolean }
  daily: { period_end: number; reroll_available: boolean; tasks: ObjectiveView[] }
  weekly: { period_end: number; tasks: ObjectiveView[] }
  story: ObjectiveView[]              // active + completed, then the last 20 claimed
  rewards: ObjectiveView[]            // completed `reward` rows
  claimable_count: number             // badge
}

// GET /objective/achievement  (own view, private codes included)
export interface OwnAchievementView {
  code: AchievementCode
  tiers: { tier: AchievementTier; earned_at: number; backfilled: boolean }[]
  current: number                     // counter or metric value
  next: { tier: AchievementTier; threshold: number } | null
}
export interface OwnAchievementListResponse {
  title_code: AchievementCode | null
  achievements: OwnAchievementView[]  // every catalogue code, earned or not
}
```

| Method | Path | Body | Response |
| --- | --- | --- | --- |
| `GET` | `/objective` | — | `ObjectiveOverviewResponse` (evaluates first) |
| `GET` | `/objective/achievement` | — | `OwnAchievementListResponse` |
| `GET` | `/player/:player_id/achievement` | — | `PlayerAchievementListResponse` (054 contract) |
| `POST` | `/objective/claim` | `{ objective_id, city_id }` | `{ objective, credited }` |
| `POST` | `/objective/claim-all` | `{ city_id }` | `{ claimed, credited }` |
| `POST` | `/objective/skip` | `{ objective_id }` | `{ objective }` |
| `POST` | `/objective/task/reroll` | `{ objective_id }` | `{ removed_id, task: ObjectiveView }` |
| `PUT` | `/player/title` | `{ achievement_code \| null }` | `{ title_code }` |

New errors (`core/objective/error.ts`, French copy in `apps/web/src/helpers/error-translations.ts`): `objective:not-found`, `objective:not-claimable`, `objective:not-skippable`, `objective:not-rerollable`, `objective:reroll-used`, `objective:title-locked`, `objective:story-out-of-order`.

## WebSocket

| `AppEvent` | WS `type` | Payload | Recipient |
| --- | --- | --- | --- |
| `ObjectiveProgressed` | — (internal, **not** forwarded) | `{ player_id, deltas: { counter, delta }[] }` | evaluation listener |
| `ObjectiveUpdated` | `objective:updated` | `{ claimable_count }` | the player; web invalidates `GET /objective` and `GET /objective/achievement` |
| `ObjectiveCompleted` | `objective:completed` | `{ kind: ObjectiveKind \| 'achievement', code, tier: AchievementTier \| null }` | the player |

### Toasts (web, `modules/objective/ws-listener.ts`, `react-toastify`)

| Case | Copy |
| --- | --- |
| Guide step completed | « Objectif accompli : <titre> — récompense disponible » with « Voir » (→ `/objectives`) |
| Task completed | « Tâche accomplie : <titre> » |
| Story quest completed | « Quête accomplie : <titre> » |
| Achievement tier | « Succès débloqué : <nom> (<Bronze/Argent/Or>) » ; gold adds « — nouveau titre disponible » |
| World event reward | « Récompense d'événement disponible » ([`053`](../053-world-events/spec.md)) |

Toasts are grouped when more than 3 arrive within 2 s (« 4 objectifs accomplis »), e.g. after the backfill or a chain of satisfied guide steps.

## Web UI

### Left column (041)

New empire entry « Objectifs » → `/objectives`, placed **first** among empire entries (above « Rapports »), with the badge pill of [`041`](../041-app-shell-navigation/spec.md) showing `claimable_count` (hidden at 0, visually hidden « à récupérer »).

### Page `/objectives` (`routes/objectives.tsx`, `modules/objective/page.tsx`)

WAI-ARIA tabs (same pattern as the chat, [`041`](../041-app-shell-navigation/spec.md)); the tab is kept in the URL (`?tab=`).

| Tab | Content |
| --- | --- |
| « Guide » | Progress « Étape 9 / 23 » + bar; the current step card (title, hint, link « Y aller », progress, reward, « Récupérer » with city select defaulting to the current city, « Passer cette étape » when allowed); the list of finished steps collapsed (« Étapes terminées (8) »). When finished: « Guide terminé » + the `guide_complete` badge. |
| « Tâches » | Two sections « Aujourd'hui » (countdown to reset) and « Cette semaine », 3 cards each: title, progress `current / target`, reward, state (« Récupérer », « Récupérée », « Expire dans 2 h »), reroll icon button « Changer cette tâche » (once a day). « Tout récupérer » at the top when ≥ 2 are claimable. Then « Récompenses d'événements » when `rewards` is non-empty. |
| « Quêtes » | One block per chain (FR chain name from 051): steps done ✓, current step with its text and progress, next steps hidden (« ??? »). Empty: « Explorez les sites d'intérêt pour découvrir des histoires. » |
| « Succès » | Grid of 24 badges (43 card grid style, [`043`](../043-catalogue-card-grids/spec.md)): icon, name, highest tier (or greyed), progress to next tier (bar + « 312 / 500 »), earned dates on hover; private ones carry 🔒 « Visible par vous seul ». Title select at the top « Titre affiché : [aucun ▾] » listing unlocked titles. |

### Dashboard strip (042)

`modules/location/dashboard/objectives-strip.tsx`, `col-span-full`, **above** the grid (below the « Attaques entrantes » alert row), ≈ 56 px, on both the city and the outpost dashboards:

```
┌ OBJECTIFS → ───────────────────────────────────────────────────────────────────────────────┐
│ Étape 9/23 · Premiers éclaireurs  ██████░░ 2 / 3   Récompense ▣ 800 ◍ 800   [Récupérer]      │
└────────────────────────────────────────────────────────────────────────────────────────────┘
```

- While the guide is unfinished: the current step (claim button when completed, using the dashboard's city; on an outpost dashboard the button opens the city select).
- Once the guide is finished: « Tâches du jour 2 / 3 · Semaine 1 / 3 » + « Récupérer (2) » when claimable.
- Title links to `/objectives`. Uses `useObjectiveOverview()`; refreshed by `objective:updated`.

## Backfill for existing players

Boot command `ensureObjectiveBackfill()` (`app/command/objective/backfill.ts`), run in `index.ts` after migrations and before jobs start. It runs only once [`054`](../054-player-profiles/spec.md)'s battle-record backfill is done (`BattleRecordPort.backfillDone()`); with the implementation order (054 deployed before this slice) it already is, otherwise the step logs and retries at the next boot, so achievements and guide steps reached through battles are always marked `backfilled`. Per human player, skipped when counter `meta:backfill_version` ≥ `OBJECTIVE_BACKFILL_VERSION` (1). In batches of 100 players, one transaction per player:

| Counter | Source (lower bound when data was cleaned up) |
| --- | --- |
| `buildings_finished` | Σ finished building levels over owned cities minus the free signup levels (3 per city founded by signup) |
| `research_finished` | Σ technology levels |
| `troops_recruited` | units currently owned (all roles) |
| `defenses_built` | defenses currently owned |
| `cities_founded` | cities owned − 1 (min 0) |
| `outposts_founded` | outposts currently owned |
| Battle counts (`attacks_*`, `defenses_*`, `units_*`, `loot_taken`, `cities_captured`) | **Not rebuilt here.** They are [`054`](../054-player-profiles/spec.md)'s `player_battle_record`, filled by its own resumable backfill job: the only battle backfill. |
| `trades_filled` / `water_earned` | `exchange_trade` rows |
| `transports_delivered`, `spy_missions`, `explorations_finished`, `reinforcements_arrived` | `report` rows of type `transport`, `spy`, `exploration`, `reinforcement` still present |

Then `evaluatePlayerObjectives` with `backfill: true`:

- Achievements reached → rows with `backfilled = true`, `earned_at` = now. **No toast** for backfilled rows (`objective:updated` only).
- Guide: steps whose condition already holds are closed in order with `status = 'claimed'`, `reward_json = {}`, `backfilled = true` (no reward: the guide pays newcomers, not veterans); the first unsatisfied step becomes active. **Newcomers** keep their rewards: when fewer than **8** steps are already satisfied, the satisfied steps become `completed` instead (claimable one by one). [`054`](../054-player-profiles/spec.md)'s `player.created_at` exists by then, but for old accounts it is only the earliest trace found, so progress stands in for seniority.
- Tasks are drawn normally on the next evaluation.

## System players

| Area | Rule |
| --- | --- |
| Counters | `ObjectiveRecorder.count` skips them. |
| Objectives / achievements | No rows; bootstrap does not create the guide for them (`ensureSystemPlayers`, [`016`](../016-system-controlled-players/spec.md)). |
| Public achievements endpoint | Returns an empty list for a system player id. |
| Their battles | [`054`](../054-player-profiles/spec.md)'s record holds deltas for every participant, system players included; this slice reads human players only (a human defending against Harrow gets `defenses_held`), consistent with [`034`](../034-rankings/spec.md). |

## Persistence

Migration `00026_objectives` (third in the implementation order, after `00024_battle_wreckage` and `00025_player_profiles`). No battle counter table: battle counts are [`054`](../054-player-profiles/spec.md)'s `player_battle_record`.

| Table / column | Columns | Indexes |
| --- | --- | --- |
| `player_counter` | `player_id` (FK player, cascade), `code` text, `value` bigint default 0, `updated_at` timestamptz | PK `(player_id, code)` |
| `player_objective` | `id` uuid, `player_id` (FK, cascade), `kind` text, `code` text, `period_key` text null (tasks), `baseline` bigint default 0, `target` bigint, `status` text, `reward_json` jsonb default `{}`, `world_event_id` uuid null (053; no foreign key, the table comes later), `rerolled` boolean default false, `backfilled` boolean default false, `assigned_at`, `completed_at` null, `claimed_at` null, `expires_at` null | unique `(player_id, kind, code, coalesce(period_key, ''))`; `(player_id, status)` |
| `player_achievement` | `player_id` (FK, cascade), `code` text, `tier` text, `earned_at` timestamptz, `backfilled` boolean default false | PK `(player_id, code, tier)`; `(player_id, earned_at desc)` |
| `player.title_code` | text null | — |

Repositories `player_counter`, `player_objective`, `player_achievement` in `adapter/database/repository/`, ports in `app/port/repository/`.

Down migration drops the three tables and the column.

## Admin tooling (021)

Admin middleware (`ADMIN_PLAYER_NAMES`, [`021`](../021-admin-operator-tools/spec.md)); page `/admin/objectives` linked from the admin home.

| Method | Path | Role |
| --- | --- | --- |
| `GET` | `/admin/objective/player?name=` | Counters, objective rows, achievements of one player. |
| `POST` | `/admin/objective/recompute` | `{ player_name?: string }` — re-runs the backfill counters (when `rebuild_counters: true`) and `evaluatePlayerObjectives` for one player or all (batched job `objective.recompute`, stately). |
| `POST` | `/admin/objective/grant-achievement` | `{ player_name, code, tier }` — manual fix (stored `backfilled = false`, logged). |
| `POST` | `/admin/objective/reset-tasks` | `{ player_name }` — expires the current period's tasks and draws new ones (support case). |

The page also shows, server-wide: players per guide step (funnel « bloqués à l'étape n »), task completion rate per code over 7 days, achievement holders per tier. These are read-only aggregate queries on `player_objective` / `player_achievement`.

## Testing

| Area | Cases |
| --- | --- |
| Recorder | Counts inside the transaction; rollback leaves no count and emits nothing; system player skipped; deltas grouped per player in one `objective:progressed` after commit. |
| Triggers | One test per stored counter source: upgrade finished (not on the already-finished branch), research, recruitment units, defenses, explore / base (outpost created) / transport / spy (report only) / reinforce arrival, return trips ignored, settle, exchange fill both parties, water earned, [`048`](../048-battle-wreckage/spec.md) collect arrival (`wreckage_collected`). Battle: `applyBattleOutcomes` calls `notify` once with [`054`](../054-player-profiles/spec.md)'s deltas and writes no `player_counter` row; achievements and tasks read battle codes through a `BattleRecordPort` stub. |
| Evaluation | `state` and `counter` conditions; `all` / `any`; idempotent re-run; concurrent evaluations serialized; achievements several tiers at once, `ON CONFLICT` no duplicate. |
| Guide | Starts at step 1; one active; already-true step completes on activation; claim opens the next; skip only when skippable and after 30 min; unshipped 049 steps auto-skipped; finishing earns `guide_complete`. |
| Tasks | Period keys around DST changes and Monday 04:00; deterministic draw; eligibility; fewer than 3 when few eligible; baseline minus triggering delta; reroll once; expiry at reset; rewards from production with minimums, storm ignored. |
| Story | Boot validation fails on duplicate codes / gaps; empty `STORY_QUESTS` accepted; start idempotent; out-of-order rejected; completion via `StoryStatePort` stub (`story:fragment_count:<arc>` with a target above 1); claim passes grants and starts the next step; claiming the final step counts nothing. |
| Claim | City ownership; double claim; refund ignores warehouse cap; claim-all excludes guide; `reward` rows expire after 14 days. |
| Backfill | Waits for `BattleRecordPort.backfillDone()`; non-battle counters from fixtures (trades, reports, levels), battle achievements from a record fixture; achievements `backfilled = true` without toast; veteran guide steps closed without reward; a player with fewer than 8 satisfied steps keeps them claimable; second boot is a no-op. |
| API | Public achievements omit private codes; system player → empty list; title locked / unlocked. |
| Web | Strip states (guide current / completed / finished → tasks); badge count; tabs with URL; claim with city select; toasts grouping; private badge label. |

## Out of scope

- Push, e-mail or browser notifications (set aside earlier); toasts are in-session only.
- Achievement-based resource rewards, premium or purchasable rewards.
- Alliance-wide objectives and alliance achievements.
- Leaderboards of achievements (rankings stay in [`034`](../034-rankings/spec.md)).
- Story content (texts, chains): [`051`](../051-lore-and-story-content/spec.md). Site, fragment and relic mechanics: [`049`](../049-exploration-sites-events/spec.md), [`050`](../050-relics/spec.md).
- Profile page rendering: [`054`](../054-player-profiles/spec.md).

## Spec cross-links to update on implementation

| Spec | Update |
| --- | --- |
| [`002`](../002-player-session-auth/spec.md) | Bootstrap creates guide step 1. |
| [`007`](../007-buildings-upgrade-queue/spec.md) / [`008`](../008-technology-research/spec.md) / [`009`](../009-troops-stationary/spec.md) / [`029`](../029-city-defenses/spec.md) | Counters on finish / progress. |
| [`010`](../010-troop-movement-combat/spec.md) / [`045`](../045-movements-revamp/spec.md) | Counters on outbound arrivals. |
| [`017`](../017-realtime-websocket/spec.md) | `objective:updated`, `objective:completed`; internal `objective:progressed`. |
| [`018`](../018-app-composition-jobs/spec.md) | `Factory.afterCommit`; boot backfill; `objective.recompute` queue. |
| [`021`](../021-admin-operator-tools/spec.md) | Admin objective routes and page. |
| [`024`](../024-player-combat-pvp/spec.md) / [`034`](../034-rankings/spec.md) | `ObjectiveRecorder.notify` after [`054`](../054-player-profiles/spec.md)'s `recordBattleStats` in `applyBattleOutcomes`; no battle counter of its own. |
| [`035`](../035-faction-exchange/spec.md) | Fill counters. |
| [`041`](../041-app-shell-navigation/spec.md) / [`042`](../042-city-dashboard/spec.md) | « Objectifs » entry and dashboard strip. |
| [`048`](../048-battle-wreckage/spec.md) | `wreckage_collected` counted at the « Récupérer » arrival (added by this slice). |
| [`049`](../049-exploration-sites-events/spec.md) | `sites_explored`, `site_events_resolved`, `fragments_found`, `story_chains_completed`; implements `StoryStatePort` (`hasFragment`, `hasVisitedSite`, `fragmentCount`) and `StoryGrantPort`; calls `startStoryQuest`. |
| [`050`](../050-relics/spec.md) | `relics_obtained`, `relic_powers_used`; implements `StoryStatePort.holdsRelic`. |
| [`051`](../051-lore-and-story-content/spec.md) | Exports `STORY_QUESTS` (`#content/quests/story`) and their texts. |
| [`053`](../053-world-events/spec.md) | `horde_waves_repelled`, `world_events_participated`, `caravan_sales`, `water_earned`; `reward` rows; `start_story_quest_for_all` calls `startStoryQuest`. |
| [`054`](../054-player-profiles/spec.md) | Consumes `listPublicAchievements` (same data as `GET /player/:player_id/achievement`) and `ACHIEVEMENTS`; provides `BattleRecordPort`. |
| `CONTEXT.md` | Vocabulary below. |

> **Since [`048`](../048-battle-wreckage/spec.md) (implemented)**: the `wreckage_collected` count belongs in `finishTroopCollectMovement` (`app/command/troop/movement/finish/collect.ts`), inside its `runCommand('troop:finish:collect')` transaction, with the amounts collected.

> **Since [`054`](../054-player-profiles/spec.md) (implemented)**: `player_battle_record` and `BattleRecordPort` (`app/port/battle-record.ts`, `Factory.getBattleRecordPort()`: `get` returns every counter with zeros for a missing row, `backfillDone` follows `data_backfill.done_at`) exist. `applyBattleOutcomes` returns `battle_record_deltas`: pass them to `ObjectiveRecorder.notify` right after `recordBattleStats`. Profiles read achievements through `PlayerAchievementPort` (`app/port/player-achievement.ts`, `Factory.getPlayerAchievementPort()`, today `EmptyPlayerAchievementPort`): bind it to `listPublicAchievements`. The contract types `AchievementCode` (a `string` placeholder to narrow to the catalogue), `AchievementTier` and `PlayerAchievementView` live in `core/player/achievement.ts` and are re-exported by the API client; the « Succès » cards show the code until `ACHIEVEMENTS` provides names, badge art and descriptions. The web profile key `['player', 'profile', …]` should also be invalidated on `objective:completed` (`kind = 'achievement'`) and `objective:updated`.

## Implementation notes

- **After commit**: `withTransaction` (`adapter/database/context.ts`) keeps the running transaction and its callbacks in one async-local scope; `afterCommit` callbacks run in order once the outermost transaction committed, are dropped on rollback and run at once outside a transaction. `Factory.afterCommit` logs a throwing callback. `TransactionalObjectiveRecorder` (`adapter/objective/recorder.ts`) buffers deltas per transaction scope and per player and registers one flush per transaction; the system flag is cached per player id. An empty `notify` still asks for an evaluation (used by `startStoryQuest`). Specs default to a no-op recorder (`test-support/vitest-setup.ts`, `Factory.setObjectiveRecorder`).
- **Counter sources**: as in the trigger catalogue, with these readings: `resources_transported` counts what reached the stock (not the overflow riding home); `spy_missions` counts successful missions only (an aborted mission, target gone, produces a report without intel and does not count); `wreckage_collected` counts what the collectors kept (a local pickup minus what went back to the cell); the exchange counts live in `countExchangeFill` (`app/command/exchange/shared.ts`), called by `executeFill` (`place.ts`) right after the trade row. `applyBattleOutcomes` calls `notify` per participant with `battleObjectiveDeltas` (positive deltas, `battles_fought` derived) right after `recordBattleStats`.
- **Evaluation** (`app/command/objective/evaluate.ts`): one pass under the `meta:evaluation` row lock. Stored counters are one query and the battle record is read on every pass (the achievements always reference battle codes); state metrics are read only for the families the open rows, the remaining Guide steps and (when drawing) the task eligibility reference (`app/query/objective/state.ts`, new repository reads `building.getMaxLevelsForPlayer` and `troop.sumCountsByCodeForPlayer`). The listener (`listener.ts`) defers each evaluation with `Factory.afterCommit`, so alliance events emitted inside a transaction are evaluated after it commits. Claim, skip and reroll take the same lock and run the pass inside their transaction.
- **Guide**: rows are created one step at a time; steps of unshipped slice 049 get `skipped` rows when reached (they stay skipped for players who passed them once 049 flips `SHIPPED_OBJECTIVE_FEATURES.exploration_sites`) and are left out of the panel. « Déjà accompli ! » compares `completed_at` with `assigned_at` (added to `ObjectiveView`). `GET /objective` adds `guide.closed` (the finished steps for « Étapes terminées (n) », auto-skipped ones left out; `done` counts them).
- **Backfill** (`app/command/objective/backfill.ts`, `core/objective/backfill.ts`): counters are raised with `GREATEST` (never lowered); `buildings_finished` = Σ levels − 3 × cities owned (every city, settled ones too, starts with 3 free levels); `spy_missions` from the owner's spy reports with `success`; `reinforcements_arrived` from host reports joined on `report_reinforcement.owner_player_id`; `resources_transported` is not rebuilt (not in the source table). Veterans (at least 8 **leading** shipped steps satisfied) get those steps as `claimed`, `backfilled`, `reward_json = {}` and the next one active; newcomers get no backfilled rows: the normal flow opens step 1, which completes at once, and each next step completes after its claim, so every reward stays claimable one by one with a single open step. The bootstrap writes `meta:backfill_version` so players created later are never backfilled.
- **Tasks**: the draw shuffles `TASK_POOL` (Fisher–Yates) with mulberry32 seeded by FNV-1a of `player_id + period_key + reroll_index`. The reroll deletes the replaced row and inserts the replacement with `rerolled = true` (reroll index 1, codes shown today excluded); `reroll_available` is « no rerolled row today ». Rewards use `AppService` earnings over cities and outposts (no world event modifier exists yet). The admin task reset deletes the current periods' rows and draws again (fresh baselines and rewards; the deterministic draw may give the same codes).
- **Story**: `StoryQuestDefinition` in `core/objective/type/story-quest.ts`; `#content/quests/story` exports the empty `STORY_QUESTS`, `#content/quests/story-texts` exports `STORY_QUEST_TEXTS` and `STORY_CHAIN_TITLES` (both empty); `ObjectiveView.story` carries `chain_title` for the « Quêtes » block heading. Boot validation also rejects a final step that is not the last one.
- **API additions**: `GET /admin/objective/stats` (the page's aggregates); `ObjectiveView.assigned_at`, `guide.closed`, `story.chain_title`. `GET /player/:player_id/achievement` answers 404 for a malformed or unknown id, like the profile. `ObjectiveError.INVALID_STORY_QUESTS` is the boot failure. Public achievements show a private title's text but never its achievement.
- **Web**: `modules/objective/{hooks,translations,parts,page,guide-tab,tasks-tab,story-tab,achievements-tab,ws-listener,toast-content}`, route `routes/objectives.tsx` (`?tab=`), alias `#objective`, `modules/location/dashboard/objectives-strip.tsx`, admin `modules/admin/objectives/page.tsx` + `routes/admin/objectives.tsx`. Toasts: the first 3 within 2 s show at once, the 4th replaces them by one « N objectifs accomplis » that keeps counting; Guide toasts carry a « Voir » link. Selects sit in fixed-width wrappers (`.field-input` is full width). Profiles (054) now show French achievement and title names.
- **Tests**: server — `core/objective/{condition,period,task,story,backfill}.spec.ts`, `adapter/objective/recorder.spec.ts`, `adapter/database/context.spec.ts` (`afterCommit`), `app/command/objective/{evaluate,claim,story,backfill,admin,listener}.spec.ts`, `app/query/objective/achievements.spec.ts`, `web/handler/objective/index.spec.ts`, trigger cases added to the finish-upgrade, finish-research, progress-recruit, progress-build, settle, explore, base, transport, spy, reinforce, collect, exchange lifecycle and battle outcome specs, `signup.spec.ts` (Guide step 1); in-memory world `app/test-support/objective-world.ts` (its evaluation lock is released at the end of the fake transaction, so concurrent passes serialise). Web — `modules/objective/{page,ws-listener}.test.ts(x)`, `modules/location/dashboard/objectives-strip.test.tsx`, nav badge in `ui/nav/menu/index.test.tsx`.
- **Exercised** on a scratch copy of the local database (`eoneom_052_check`, dropped afterwards): the server booted on port 3100, applied `00026`, backfilled the one human player (counters checked by hand: 34 building levels finished, 5 research levels, 4 explorations; Guide steps 1–10 closed without reward, 11–12 skipped, « Transporteurs » active; no system player row), did nothing at the second boot; `GET /objective`, the reroll (then `objective:reroll-used`), a Guide claim (stock credited, next step opened), a task claim (`daily_tasks_claimed` counted, `objective:progressed` emitted after the commit and evaluated), the title lock, the public endpoint and its 404, the profile, and every admin route (including the `objective.recompute` job) answered as expected; `down` then `up` of `00026` ran cleanly.

## Follow-ups

- **Visual pass**: the panel, the strip and the toasts were checked through tests and the build only, not in a browser.
- **Badge art**: the « Succès » grid and the profile cards use plain 043-styled cards with names; badge art and the compact `CatalogueCard` look are still to do.
- **Evaluation load**: every counted fact triggers one evaluation pass (recruitment progress ticks included); worth watching, a short per-player debounce would be the fix.
- **`resources_transported` backfill**: veterans start « Convoyeur » at 0; transport reports' resources could feed it.
- **Later slices**: 049 flips `exploration_sites` and binds `StoryStatePort` / `StoryGrantPort`; 051 fills `STORY_QUESTS` and the texts; 053 creates `reward` rows.

## Vocabulary (in `CONTEXT.md`)

**Objective**:
Something the game asks a Player to achieve, tracked by the server: a Guide step, a Task, a Story quest or a world event reward to collect. Completed Objectives are claimed for their reward.
_Avoid_: mission, goal, challenge

**Guide**:
The ordered line of Objectives that teaches a new Player the game, one step at a time (FR « Guide »).
_Avoid_: tutorial, onboarding

**Achievement**:
A permanent, dated distinction earned automatically when a Counter reaches a threshold, in tiers bronze, silver, gold (FR « Succès »). Some are private.
_Avoid_: trophy, badge (the badge is only its picture), medal

**Task**:
A daily or weekly Objective drawn for one Player among what they can currently do (FR « Tâche »).
_Avoid_: daily, chore, bounty

**Story quest**:
An Objective that is one step of an authored story chain found through exploration (FR « Quête »).
_Avoid_: mission, adventure

**Counter**:
A per-Player cumulative total of a game fact (buildings finished, attacks won…), the input of Objectives and Achievements. Never decreases.
_Avoid_: stat, metric (a metric is read from the current state)

**Title**:
A cosmetic label a Player may display, unlocked by the gold tier of an Achievement.
_Avoid_: rank (rankings are slice 034), badge

## Exploration ([`049`](../049-exploration-sites-events/spec.md))

`SHIPPED_OBJECTIVE_FEATURES.exploration_sites` is on: Guide steps « site » and « journal » open for players who reach them and « Fouilles » tasks are drawn. 049 counts `sites_explored` (an event drawn at a site), `site_events_resolved` (every resolution, timeout included; not trouvailles), `fragments_found` (new fragments only) and `story_chains_completed` in the transaction of each fact. `StoryStatePort` is `adapter/exploration/story-state.ts` (Journal reads; `holdsRelic` false until 050) and `StoryGrantPort` is `adapter/exploration/story-grant.ts`; `startStoryQuest` is called for the `order` 1 quest of `chain_<id>` / `lore_<arc>` when defined.

## Relics ([`050`](../050-relics/spec.md))

`relics_obtained` is counted when a player becomes a holder by rebuild, excavation (dig or « Résurgence ») or theft (not evacuation, transfer or admin assign); `relic_powers_used` on each successful activation (actives and `on_activate` world powers). `StoryStatePort.holdsRelic` answers `held` or `in_transit` copies. `SHIPPED_OBJECTIVE_FEATURES.relics` is on.

## World events ([`053`](../053-world-events/spec.md))

World event rewards are `player_objective` rows of kind `reward` (`code = 'ash_night'`, `world_event_id`, `status = 'completed'`, `expires_at` + 14 days) with `period_key` `<world_event_id>:<n>`, since the unique index `(player_id, kind, code, period_key)` would otherwise allow one row per player for every horde. Counters `horde_waves_repelled`, `world_events_participated`, `caravan_sales`, `water_earned` are counted; `start_story_quest_for_all` calls `startStoryQuest`; `server_counter` story triggers sum `player_counter`. `STORY_QUESTS` and its texts ship with 051 §7. The base production of rewards ignores storms (`world_events: false`).

## Guilds ([`056`](../056-guilds/spec.md))

Counters `guild_jobs_delivered` and `guild_jobs_posted`; Guide step `guide_guild` « Choisir une guilde » (metric `in_guild`, skippable) after the Command Center step; achievement `craftsman` « Homme de métier » (1 / 10 / 50).

## Journal discovery ([`059`](../059-journal-discovery/spec.md))

In « Quêtes », the cards of lore story quests (chain code `lore_*`) show the found count (« 5 fragments trouvés ») without target or progress bar, since the target would reveal an arc's size; they complete and claim as before. Chain quests keep their bar. The Guide step « Le Journal » (`fragments_found` ≥ 1) and the fragment achievements are unchanged.

## Resource routes ([`061`](../061-resource-routes/spec.md))

Route trips count as transports: `transports_delivered` and `resources_transported` (what reached the destination stock, an ally's city included) are counted by the transport finish as for any transport; return trips count nothing.

## Early-game rebalance: the outpost loop

The loop is taught in the order it is played: « Un avant-poste » (any unit, a scout will do) → « Faire travailler l'avant-poste » (`guide_outpost_work`, new: make it permanent and station gatherers) → « Transporteurs » (moved after the outpost) → « Ravitailler la ville ». Gatherers unlock at cloning factory 2 and carriers at 3 ([`009`](../009-troops-stationary/spec.md)), so each step needs only one more level.

- **Metric** `outposts_worked`: permanent outposts where the player has at least one unit of role `cultivator` or `salvager` with a count above 0 on the cell (`ObjectiveStateQuery`, outpost list then troops per cell). It has no counter: `outpostSetPermanent` and a `base` arrival that joins an existing outpost call `ObjectiveRecorder.notify` with no delta, and `GET /objective` evaluates anyway.
- **Position**: the Guide's position is now its **first step not closed** (claimed or skipped), no longer its highest row. Rows are keyed by step code, so a reorder needs no migration: a step missing in front of the position opens when the position reaches it, and a row opened under the old order waits untouched until then (it is then evaluated, so it completes at once if it already holds). While a step is `completed`, nothing else opens. The panel's current step is the lowest open row, as before.
- **Players already in the line** at deploy: « Transporteurs » active → « Un avant-poste » opens first and the carriers row waits; « Transporteurs » to claim → claim first, then the outpost; carriers claimed, outpost open or claimed → the gatherers step comes next, « Transporteurs » is never shown again. `passed_with: 'guide_transport'`: a player who had already claimed or skipped « Ravitailler la ville » is past the new step; when the position reaches it, it closes at once, `completed` (reward to claim, toast) if they already have a worked outpost, `skipped` otherwise, so it never stands in front of their current step. A finished line stays finished (or reopens only for that one claimable reward). Nobody loses a claimable reward and no claimed step comes back.
- The admin funnel (« bloqués à l'étape n ») may count a player of the first case on two steps until the position reaches the old carriers row.

## First steps ([`066`](../066-first-steps/spec.md))

- The dock reveal reads the Guide position by step code: Événements once `guide_explore` is closed, Classements once `guide_outpost` is closed, Guildes at `guide_guild` reached, all of them once the line is finished. Any Guide step whose « Y aller » leads to a dock entry also reveals that entry when it becomes the current step (`GUIDE_STEP_DOCK_LINK`, checked against the web links by a test).
- The tutorial's last bubble points at the dashboard objectives strip, quotes the current step title and follows its link on « Commencer ».
- `guide_wall` « Y aller » now opens Défense (new `defense` link target, label « Défense »): the Enceinte is built there, not from Bâtiments.
- Claiming or skipping an objective refreshes the onboarding state (`useObjectiveMutation` invalidates `['onboarding']`).
- The players' counter `meta:dock_backfill_version` sits next to `meta:backfill_version` in `player_counter`; the dock backfill runs after this slice's objective backfill and waits for it per player.
- `CONTEXT.md`: « Guide » now points to « Tutorial ».

## Evidence index

| Area | Paths |
| --- | --- |
| Core | `apps/server/src/core/objective/` (`counter.ts`, `condition.ts`, `period.ts`, `task.ts`, `story.ts`, `backfill.ts`, `objective.ts`, `type.ts`, `type/story-quest.ts`, `error.ts`, `constant/{guide,achievement,task,feature}.ts`), `apps/server/src/core/player/achievement.ts` (narrowed `AchievementCode`), `apps/server/src/core/events.ts` |
| Content | `apps/server/src/content/quests/{story,story-texts}.ts`, `#content/*` in `apps/server/{package.json,tsconfig.json,vite.config.ts}` |
| Transactions and ports | `apps/server/src/adapter/database/context.ts` (`afterCommit`), `apps/server/src/adapter/factory.ts`, `apps/server/src/app/port/{objective-recorder,story-state,story-grant}.ts`, `apps/server/src/adapter/objective/{recorder,story-state,story-grant}.ts`, `apps/server/src/adapter/player-achievement.ts` |
| Persistence | `apps/server/src/adapter/database/migrations/00026_objectives.ts`, `apps/server/src/adapter/database/types.ts`, `apps/server/src/adapter/database/repository/{player-counter,player-objective,player-achievement}.ts` (+ `building.ts`, `troop.ts`, `player.ts` reads), `apps/server/src/app/port/repository/{player-counter,player-objective,player-achievement}.ts` |
| Commands and queries | `apps/server/src/app/command/objective/{evaluate,claim,skip,reroll,start-story-quest,set-title,backfill,admin,listener,production}.ts`, `apps/server/src/app/query/objective/{state,view,overview,own-achievements,public-achievements,admin}.ts` |
| Counter sources | `apps/server/src/app/command/{building/finish-upgrade,technology/finish-research,troop/progress-recruit,defense/progress-build,city/settle}.ts`, `apps/server/src/app/command/troop/movement/finish/{explore,base,transport,spy,reinforce,collect}.ts`, `apps/server/src/app/command/exchange/{shared,place}.ts`, `apps/server/src/app/command/combat/apply-battle-outcomes.ts` |
| Boot, jobs, HTTP, WS | `apps/server/src/index.ts`, `apps/server/src/app/command/player/bootstrap.ts`, `apps/server/src/adapter/job-queue/objective/recompute.ts` (+ `job-queue.ts`, `register-workers.ts`, `index.ts`), `apps/server/src/web/handler/objective/index.ts`, `apps/server/src/web/handler/admin/objective/index.ts`, `apps/server/src/web/router.ts`, `apps/server/src/web/ws.ts` |
| API client | `packages/api-client/src/endpoints/objective/{shared,overview,achievement,claim,index}.ts`, `packages/api-client/src/endpoints/admin/objective.ts`, `packages/api-client/src/events.ts`, `packages/api-client/src/index.ts` (`ACHIEVEMENTS`, `ObjectiveError`, codes) |
| Web | `apps/web/src/modules/objective/`, `apps/web/src/routes/objectives.tsx`, `apps/web/src/modules/location/dashboard/objectives-strip.tsx` (+ city and outpost dashboards), `apps/web/src/ui/nav/menu/{index,entry}.tsx`, `apps/web/src/modules/auth/hooks.ts`, `apps/web/src/helpers/error-translations.ts`, `apps/web/src/modules/player/translations.ts`, `apps/web/src/modules/admin/{layout.tsx,objectives/page.tsx}`, `apps/web/src/routes/admin/objectives.tsx` |
| Tests | see Implementation notes |

## Assumptions (confirm on review)

1. **Counters over an event log**: no table of raw facts is kept; Counters plus state metrics are enough for every objective listed, and keep the database small. A later need (e.g. "win 3 battles in a row") would add a dedicated counter.
2. **Guide rewards and order**: the 23 steps and amounts above (≈ 41 000 plastic and mushroom in total, 350 plasma, 700 water) are first-pass values for a playtest; steps 20, 21, 23 are skippable after 30 min.
3. **Achievements have no resource reward**; only gold tiers unlock a title, and one title is displayed at a time.
4. **Private achievements**: `archivist`, `storyteller`, `relic_bearer` are hidden from public profiles because relics and Journal progress are not public. They still unlock a title (title text only).
5. **Three tiers** (bronze / argent / or) for every achievement except `guide_complete` (single gold tier); thresholds above are first-pass.
6. **Resets in real time** at 04:00 `Europe/Paris` (daily) and Monday 04:00 (weekly), not scaled by `GAME_TIME_SCALE`; unclaimed completed tasks expire at the reset (no automatic payout).
7. **Task rewards scale with the player's own production** (30 min daily, 4 h weekly, with minimums), fixed at draw time; targets are fixed per code (not scaled).
8. **One free daily reroll**, none for weekly tasks.
9. **Claim target city**: the player chooses the city (current city by default); rewards ignore the warehouse cap like deliveries.
10. **Backfill**: veterans' satisfied guide steps close without reward; players with fewer than 8 satisfied steps count as newcomers and keep them claimable ([`054`](../054-player-profiles/spec.md)'s `player.created_at` is only an earliest-trace estimate for old accounts, so progress decides).
11. **Battle counters for reinforcement owners** follow [`054`](../054-player-profiles/spec.md): they get a defense held or lost and a share of `units_destroyed`, like the host; draws count as a defense held for the defending side and as `attacks_drawn` (not lost) for the attacker; `units_destroyed` counts every destroyed unit, defenses included (034 loss lines).
12. **One source of battle counts**: [`054`](../054-player-profiles/spec.md)'s `player_battle_record` holds every battle statistic (including `loot_taken` and `cities_captured`), written in `applyBattleOutcomes` with its single backfill; this slice reads it through `BattleRecordPort`, adds only `ObjectiveRecorder.notify` in the same transaction, and keeps `player_counter` for non-battle facts (`horde_waves_repelled` stays a 053 world event counter).
13. **Unshipped dependencies**: steps and tasks relying on the counters of [`049`](../049-exploration-sites-events/spec.md), [`050`](../050-relics/spec.md) or [`053`](../053-world-events/spec.md) are auto-skipped / ineligible until those slices land, so 052 ships before them ([`048`](../048-battle-wreckage/spec.md) and [`054`](../054-player-profiles/spec.md) ship before 052).
14. **Story quest start** is driven by [`049`](../049-exploration-sites-events/spec.md) (chain start, first fragment of a lore arc) and by [`051`](../051-lore-and-story-content/spec.md) story events through [`053`](../053-world-events/spec.md); story quests never expire. `story_chains_completed` is counted by [`049`](../049-exploration-sites-events/spec.md) when the Journal chain completes, not by claiming the final quest. Story texts are served by the API from server content.
15. **Build order**: this slice ships after [`048`](../048-battle-wreckage/spec.md) and [`054`](../054-player-profiles/spec.md) and before [`049`](../049-exploration-sites-events/spec.md), [`050`](../050-relics/spec.md), [`051`](../051-lore-and-story-content/spec.md) and [`053`](../053-world-events/spec.md); it creates `apps/server/src/content/` and the `#content/*` alias.

## UI consistency (slice 067)

Objective rewards are drawn by the shared `ResourceList`; story step texts are linkified.

## Fog and reconnaissance (slice 064)

Counters `cells_mapped`, `reconnaissance_hops`, `first_contacts`; achievement `cartographer` « Cartographe » (1 000 / 5 000 / 20 000 cells, 26 achievements); Guide step `guide_reconnaissance` « Pousser plus loin » after `guide_explore`, passed with `guide_site`. See [`064`](../064-fog-and-reconnaissance/spec.md).

## Territory (slice 065)

Counter `territory_peak` (the player's territory size, only ever raised, camps add nothing); public achievement `landholder` « Seigneur des terres » (50 / 150 / 300 cells, 27 achievements). No Guide step. See [`065`](../065-territory/spec.md).

## Halte, redirection et interception (slice 068)

Counter `field_encounters_won` (encounters won as the post side) and public achievement `ambusher` « Embusqué » (5 / 25 / 100). See [`068`](../068-halt-and-interception/spec.md).

## Occupation, milice et révolte (slice 070)

`city_taker` becomes « Occupant » (counter `occupations`, renamed from `cities_captured` with its values kept); « Libérateur » is added. See [`070`](../070-occupation/spec.md).

## Liens d'objectifs et notification de recrutement (slice 078)

`ObjectiveView.targets`: the buildings and technologies the objective's condition names (`conditionTargets`, any depth of `all` / `any`), each with its level and `reached`. The Guide card shows them under the hint in an « À atteindre » line, each an `EntityLink` to its catalogue detail, and « Y aller » opens the detail of the first target not reached (« Y aller (Centre de recyclage) »). The links open in the current city, else the oldest. Two hints now use the catalogue names: « centre de recyclage », « ferme à champignons ». See [`078`](../078-objective-links-and-recruit-notice/spec.md).

## Perce-nuages (slice 076)

- Stored counter `clearings_launched`: +1 per Ensemencement.
- Achievement `rainmaker` « Perce-nuages » at 1 / 10 / 50, public; the gold tier unlocks the Title « Perce-nuages ».

See [`076`](../076-favourable-weather-and-seeding/spec.md).
