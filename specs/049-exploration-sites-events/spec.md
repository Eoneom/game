# Slice 049 — Exploration: sites of interest, events and story chains

**Status**: Implemented on `main` (slice 049, with the site content of [`051`](../051-lore-and-story-content/spec.md) §2–§4): migration `00027_exploration_sites`, 80 public sites of 8 types spawned at boot and refilled by `world.sites.maintain`, expeditions that wait at their site for a choice (stance, 6 h timeout job `expedition.event-expire`), seeded server-side outcomes with the full effect engine (guardian skirmishes included), 12 % trouvailles, the Journal, `expedition` reports, the WebSocket events, the admin routes and the web map layer, wizard, movement rows, dialog and Journal page. Story chains, relics and story quests are wired with empty content until slices 050 / 051. See [Implementation notes](#implementation-notes).

**Index**: Exploration: sites, events and story chains

## Summary

Plain exploration is "not really useful" today: an `explore` movement reveals the resource and solar coefficients of **one** cell (`AppService.getExploredCellIds` returns `[cell.id]`), writes an `exploration` report and sends the troops home (`app/command/troop/movement/finish/explore.ts`). This slice turns exploration into the game's **storytelling engine** (decision « Exploration: sites, events, stories » of [`docs/richness-decisions.md`](../../docs/richness-decisions.md)):

1. **« Sites d'intérêt »** appear on the world map: collapsed bunkers, stranded convoys, sunken towers, sealed laboratories… They are visible to everyone, **deplete after a few visits** and **new ones spawn** elsewhere.
2. Sending an **`explore` movement to a site** makes it an **expedition**: on arrival the server draws a **site event** (short French scene) with **2–3 choices** (bold / careful / leave). The troops **wait at the site** until the player chooses or a timeout applies the player's pre-set **stance**. The chosen option resolves into weighted **outcomes**: resources (plastic, mushroom, plasma, water), **lore fragments**, troop losses, a small guardian **skirmish**, recruits, nothing — or the **reveal of a private site**, the next step of a story chain.
3. **Fragments** are collected in the **« Journal »**, a per-player codex grouped into **arcs** (two lore arcs and one **story chain** per relic of [`050`](../050-relics/spec.md)).
4. **Story chains** are authored data: a fragment points to a location (« à l'est, sous la tour d'eau effondrée… ») where a **private trace site** appears; visiting it gives the next fragment; the last step unlocks the relic's rebuild or reveals its **dig site** ([`050`](../050-relics/spec.md)).
5. All texts, ids, conditions and weights live in **typed TypeScript data files in the repository**, checked by validation tests. All randomness is drawn **on the server**; the client never sees pending outcomes.

The content itself (lore bible, ~40 site events, chain outlines) is specified in [`051`](../051-lore-and-story-content/spec.md). Leftover battle wreckage revealed by exploring a cell is spec [`048`](../048-battle-wreckage/spec.md)'s job; this slice only calls its `revealWreckage` helper from the explore saga and the `reveal_area` effect.

**Depends on**: [`005`](../005-world-grid-visibility/spec.md) (grid, terrain, exploration), [`010`](../010-troop-movement-combat/spec.md) (movements, explore saga, return trips), [`012`](../012-communication-reports/spec.md) (reports), [`016`](../016-system-controlled-players/spec.md) / [`025`](../025-lawless-human-faction/spec.md) (system players, Ash Liturgy units), [`017`](../017-realtime-websocket/spec.md) (events), [`024`](../024-player-combat-pvp/spec.md) (pure combat engine `CombatService.simulateBattle`), [`026`](../026-plasma-economy/spec.md) / [`035`](../035-faction-exchange/spec.md) (plasma, water, transport weights), [`028`](../028-command-center-shelter/spec.md) (movement cap), [`039`](../039-confederation-identity/spec.md) (carrier capacity bonus), [`044`](../044-world-map-revamp/spec.md) (map layers, cell menu, drawer), [`045`](../045-movements-revamp/spec.md) (send wizard, movement rows), [`047`](../047-original-artwork/spec.md) (art conventions). Pairs with [`048`](../048-battle-wreckage/spec.md) (wreckage reveal), [`050`](../050-relics/spec.md) (relics), [`051`](../051-lore-and-story-content/spec.md) (content), [`052`](../052-quests-and-achievements/spec.md) (story quests, objective counters), [`053`](../053-world-events/spec.md) (story world events, « Résurgence »), [`054`](../054-player-profiles/spec.md) (profiles never show the Journal).

**Implementation order** (the seven richness slices, one migration each in this order): [`048`](../048-battle-wreckage/spec.md) (`00024_battle_wreckage`) → [`054`](../054-player-profiles/spec.md) (`00025_player_profiles`) → [`052`](../052-quests-and-achievements/spec.md) (`00026_objectives`) → **049** (`00027_exploration_sites`) → [`050`](../050-relics/spec.md) (`00028_relics`) → [`051`](../051-lore-and-story-content/spec.md) (content only, no migration) → [`053`](../053-world-events/spec.md) (`00029_world_events`). No hard dependency forces another order: every call from an earlier slice into a later one goes through a port bound to a no-op until the later slice ships. This slice comes after 048 (`revealWreckage`, « Fouiller la case » on explored empty cells) and 052 (`ObjectiveRecorder`, `startStoryQuest`, the `StoryStatePort` / `StoryGrantPort` interfaces it implements, the `apps/server/src/content/` folder and `#content/*` alias). It comes before 050: `StoryStatePort.holdsRelic` answers `false` and `relic_dig` goes through `RelicExcavationPort`, bound by 050 (no content uses `relic_dig` before 051); `surfacing` sites only appear once 050 and 053 ship. Until 051 lands, the content registry holds only test fixtures: no site type exists, so the spawner creates no site and plain explores roll no trouvaille (exploration behaves as today). 051 §2–§4 (site types, site events, trouvailles, loose fragments) need only this slice's schema, so they could be written with this slice if sites should go live earlier.

## Decisions (locked)

| Topic | Decision |
| --- | --- |
| **Action** | **No new `MovementAction`**: `explore` is **redefined**. Exploring a cell still reveals its coefficients; exploring a cell that holds a **site** visible to the sender turns the movement into an **expedition**. « Explorer » becomes available on explored cells too (sites, and wreckage search for [`048`](../048-battle-wreckage/spec.md)). Plain explores of cells without a site get a small chance of a **« trouvaille »** (one-shot event without choice). |
| **Choice timing** | **On arrival, troops wait at the site.** The event is shown when they arrive; the player answers from a dialog. If no answer within **6 h**, the **stance** chosen in the send wizard (« Prudence » by default) picks the choice. Waiting troops keep their movement row, so they **count toward the movement cap** ([`028`](../028-command-center-shelter/spec.md)) until the return trip replaces it ([Movement cap](#movement-cap)). |
| **Sites** | **Public sites** (8 types, ≈ 80 on the map at once, each 3–5 visits, one visit per player per site) are visible to every player regardless of exploration. **Private sites** (chain **traces** and relic **dig sites**) are visible to their owner only. |
| **Randomness** | Drawn server-side from an injectable random source; each site event stores a **seed** drawn at arrival and every roll derived from it. The client receives the scene and the choices, never weights or outcomes before resolving. |
| **Content** | Hand-written French, **TypeScript data modules** under `apps/server/src/content/` (import alias `#content/*`, both created by [`052`](../052-quests-and-achievements/spec.md)), validated by unit tests (ids, references, weights, text lengths, reachability of every chain). No runtime generation. |
| **Fragments** | Stored per player in the **Journal**; never lost (not stealable, not shown on profiles, [`054`](../054-player-profiles/spec.md)). |
| **Resources found** | Carried home **on the return trip**, within the expedition's transport capacity; the excess is left behind (said in the report). |
| **Skirmishes** | Guardian fights are resolved instantly with the existing pure engine `CombatService.simulateBattle` (5 rounds, [`024`](../024-player-combat-pvp/spec.md)) against **authored** guardian stacks; no battle row, no map entity, no system player involved. |
| **System players** | **Never** trigger site events: their `explore` on a site cell is a plain explore that consumes no visit. |

## Vocabulary (to add to `CONTEXT.md` on implementation)

**Site** (FR « site d'intérêt »):
A remarkable place on a world cell (bunker, convoy, tower…) that troops can explore to trigger a Site event. A Site is **public** (visible to every Player, depletes after a few visits) or **private** (a trace or dig site visible to one Player only).
_Avoid_: point of interest, POI, dungeon, location (a location is a city or outpost)

**Expedition** (FR « expédition »):
An `explore` movement whose destination holds a Site visible to its owner, from departure until its Site event is resolved and the troops head home.
_Avoid_: adventure, quest, mission

**Site event** (FR « événement »):
The scene drawn when an Expedition arrives at a Site: a short text, 2–3 Choices and their weighted outcomes.
_Avoid_: encounter, random event (world events are a different thing, slice 053)

**Stance** (FR « consigne »):
The kind of a Choice — `bold` (« Audace »), `careful` (« Prudence ») or `leave` (« Se retirer ») — and the default the Player sets when sending an Expedition, applied when the choice times out.
_Avoid_: mode, difficulty

**Fragment** (FR « fragment »):
A piece of written lore (log, letter, label, transcript) collected through exploration and kept forever in the Player's Journal.
_Avoid_: card, collectible, clue item

**Journal**:
A Player's codex of Fragments, grouped into arcs, with their progress. Private.
_Avoid_: codex (in UI copy), log, diary

**Story chain** (FR « récit »):
An authored sequence of Fragments where each Fragment reveals the private Site holding the next one; each chain leads to one Relic ([`050`](../050-relics/spec.md)).
_Avoid_: questline (quests are slice 052), storyline

## 1. Sites

### Site kinds

| Kind | Visible to | Created by | Visits | Ends |
| --- | --- | --- | --- | --- |
| `public` | Every player, explored cell or not | Spawner (boot + maintenance job) | `visits_left` 3–5, shared, **one per player per site** | Depleted (0 visits), expired (lifetime), or admin |
| `trace` | Its owner only | A chain fragment outcome (`reveal_site`) | Unlimited until the chain step succeeds | Step succeeded (deleted), admin |
| `dig` | Its owner only | The last fragment of an excavation chain ([`050`](../050-relics/spec.md)) | Unlimited until the relic is dug | Relic dug, admin. While no copy is available the dig event gives a one-time consolation and the site stays (« Le site est vide… pour l'instant »), so the player can come back when a copy returns to the world ([`050`](../050-relics/spec.md) « Dispersal ») |
| `surfacing` | Every player | [`050`](../050-relics/spec.md) `RelicWorldPort.surfaceSite` for the « Résurgence » world event ([`053`](../053-world-events/spec.md)) | Unlimited attempts, no visit consumed | Relic dug (first winner), or the world event's end (72 h: 053 calls `RelicWorldPort.endSurfacing`, which deletes the site) |

### Public site types (first release)

| Type code | FR name | Terrain allowed | Visits | Tier weights (1 / 2 / 3) | Flavour |
| --- | --- | --- | --- | --- | --- |
| `bunker` | « Bunker effondré » | ruins | 4 | 60 / 30 / 10 | Pre-collapse shelters, supplies, logs |
| `convoy` | « Convoi échoué » | forest, ruins | 3 | 70 / 25 / 5 | Stranded trucks, cargo, scavengers |
| `tower` | « Tour affaissée » | ruins | 4 | 60 / 30 / 10 | Collapsed towers, antennas, views |
| `laboratory` | « Laboratoire scellé » | ruins | 3 | 30 / 50 / 20 | Ostrel labs and data centres of our era — main source of chain starts |
| `grove` | « Bosquet muté » | forest | 4 | 60 / 30 / 10 | Mutated growth, mycelium, spores |
| `depot` | « Dépôt militaire » | forest, ruins | 4 | 50 / 35 / 15 | Pre-collapse army caches, mines |
| `ash_altar` | « Autel des cendres » | any | 3 | 0 / 60 / 40 | Ash Liturgy shrines — dangerous, hints of the Collapse years and the Grand Feu |
| `spring` | « Source souterraine » | lake, or a land cell next to a lake | 5 | 70 / 25 / 5 | Clean water, plasma seepage |

Exact names, descriptions and art briefs: [`051`](../051-lore-and-story-content/spec.md).

### Tiers (« Danger »)

Each public site has a `tier` 1–3, shown as « Danger ●○○ / ●●○ / ●●● ». The tier scales the **numbers** of an event's outcomes, not its text:

| Constant | Tier 1 | Tier 2 | Tier 3 |
| --- | --- | --- | --- |
| `SITE_TIER_REWARD_MULTIPLIER` | 1 | 3 | 8 |
| `SITE_TIER_LOSS_MULTIPLIER` | 1 | 1.5 | 2 |
| `SITE_TIER_GUARDIAN_MULTIPLIER` (skirmish stack counts) | 1 | 2.5 | 6 |

Trace and dig sites have no tier: their events carry absolute numbers.

### Spawn rules

| Rule | Value |
| --- | --- |
| Target count of active public sites | `SITE_TARGET_COUNT` = **80** (≈ 1 per 125 cells) |
| Cell | Free (no city, no outpost, no other site of any kind, private ones included), terrain allowed by the type |
| Distance to settlements | No city within **2** cells (Chebyshev), so a site is never in someone's backyard |
| Spacing | ≥ **4** cells (Manhattan) from another public site |
| Type draw | Weighted: `bunker` 18, `convoy` 18, `tower` 14, `grove` 14, `depot` 12, `spring` 10, `laboratory` 8, `ash_altar` 6; a type whose terrain has no free cell left is skipped |
| Lifetime | `SITE_LIFETIME_MS` = **5 days** (scaled by `GAME_TIME_SCALE`) from spawn; an expired site disappears even with visits left |
| Respawn | Job `world.sites.maintain` every **30 min**: deletes depleted / expired sites older than 24 h, then spawns up to **5** new sites while below the target (gradual refill) |
| Boot | `ensureSites()` after `generateWorld()` in `apps/server/src/index.ts`: fills up to the target at once on an empty world |
| Settling | `base` on a public site cell (temporary outpost) is refused with `site:cell-has-site`; a city cannot be founded there (same error from settle). Private sites never block anyone (see relocation). |

The spawner lives in `core/site/spawner.ts` (pure: candidate cells, weights, injected random source) and `app/command/site/maintain.ts` (reads cells from `WorldCellCache`, settlements, sites; writes new rows).

### Visits and depletion

- A visit is **consumed on arrival** when a site event is drawn (row lock on the site, `visits_left − 1`, a `site_visit (site_id, player_id)` row). At 0, `depleted_at` is set and the site leaves `/world/sites` at once.
- **One visit per player per public site**: `createTroopMovement` refuses an `explore` to a public site the player already visited (`site:already-visited`). The check runs again at arrival (two expeditions in flight): the second one becomes a plain explore with the note « Vous avez déjà fouillé ce site. ».
- An expedition arriving at a site that **depleted or expired** meanwhile becomes a plain explore with the note « Le site a été vidé avant votre arrivée. » (no visit, normal `exploration` report).
- Several players can be **at the same site at once**; each gets their own site event.

### Private site location (traces and dig sites)

A `reveal_site` outcome carries an **anchor rule** (content, below). The server picks the cell when the outcome resolves:

1. Origin point: the **previous site of the chain** (the site where the fragment was found), so the story travels across the map.
2. Candidate cells: Manhattan distance in `[min, max]` from the origin, terrain in the rule's list (any if omitted), free (no settlement, no site), no city within 1 cell; optional `direction` (`n`, `ne`, `e`, … — 90° cone) to match the text.
3. Pick uniformly with the event's seed. If none, widen the ring by 3 cells up to 3 times, then drop the direction, then drop the terrain.
4. The fragment text is rendered with `{x}`, `{y}`, `{direction}` (« au nord-est »), `{distance}` (cells) and stored rendered in `journal_fragment.rendered_text` so it never changes.

**Relocation**: when a city or outpost is created on a cell that holds private sites (their owners are invisible to the founder), each such site moves to the nearest free cell (spiral search, same terrain if possible) in the same transaction; the owner gets `site:updated` and the Journal entry shows « La piste s'est déplacée : ({x}, {y}) ».

## 2. Exploration and expeditions

### `explore` rules (server)

| Destination | Today | After this slice |
| --- | --- | --- |
| Any cell | Allowed by the server; the wizard offers it on unexplored cells, and on explored empty cells since [`048`](../048-battle-wreckage/spec.md) (« Fouiller la case ») | Server: **unchanged** (any cell). Wizard / map keep both and add any cell with a visible site (« Explorer le site »). |
| Cell with a visible site | — | Becomes an **expedition**: `movement.site_id` stored at creation (the site visible to the sender on that cell; a private site of the sender wins over a surfacing site, which wins over a public one). Public site already visited → `site:already-visited`. |
| Troops | Any, ≥ 1 | Unchanged. The composition matters for choices (requirements) and for how much can be carried back. |

`POST /troop/movement` (and `/estimate`) accepts an optional `site_stance: 'bold' | 'careful' | 'leave'` (default `careful`), stored in `movement.site_stance`; ignored without a site.

### Arrival (`sagaFinishExplore`)

Order of operations in `finishTroopExploreMovement` (one transaction):

1. Mark the cell explored (unchanged) and call [`048`](../048-battle-wreckage/spec.md)'s `revealWreckage({ player_ids: [owner], cell_ids: [cell_id], seen_at: arrived_at, source: 'exploration' })` (`app/command/wreckage/reveal.ts`). The wreckage seen is written into the `exploration` report's `resources` (048) or into the expedition report's `wreckage_seen`.
2. If the movement owner is **system-controlled** → plain explore (today's behaviour), stop.
3. Resolve the site: `movement.site_id` still active and visible to the owner, otherwise none (notes above).
4. **No site** → roll `TROUVAILLE_CHANCE` (**12 %**): on success draw a `trouvaille` event (no choice), resolve it at once (resources / fragment / nothing), write an `expedition` report instead of the `exploration` one, send the troops home. On failure: today's `exploration` report and return trip.
5. **Site** → lock it, consume a visit (public), draw the site event (below), insert `site_event` (`status = pending`, `seed`, `expires_at = arrived_at + SITE_EVENT_CHOICE_TIMEOUT_MS`), set `movement.site_event_id`; **no return trip yet**. Schedule job `expedition.event-expire` at `expires_at`. Emit `expedition:event-pending`.

### Drawing the event

Candidates: events of the site's type (public), or the authored step event (trace / dig), filtered by **conditions** against the player (Journal state, faction, chain progress, troop profile). Then:

- Exclude the last **3** events this player resolved at sites of the same type (variety), unless that leaves nothing.
- Pick by `weight` with the seed.
- Store `event_id` and the **troop profile** at arrival (`counts per role`, `combat_attack` as in `IntelService.estimateStrength`, `transport_capacity` with the logistics bonus) in `site_event.profile_json`.

### Waiting at the site

| Aspect | Rule |
| --- | --- |
| Movement row | Kept, `site_event_id` set, `arrive_at` in the past; listed in « Sortants » with the state « En attente d'ordres » ([`045`](../045-movements-revamp/spec.md)). Counts toward the cap. |
| Troops | Stay attached to the movement; they cannot be attacked (they are not a field stack), recalled or reinforced. |
| Timeout | `SITE_EVENT_CHOICE_TIMEOUT_MS` = **6 h**, **not** scaled by `GAME_TIME_SCALE` (it is a human delay). |
| Default choice | The choice whose `stance` equals `movement.site_stance`; if the event has none or its requirements are unmet: `careful`, then `leave`, then the first available choice. Stored as `site_event.default_choice_id` at arrival and shown in the dialog (« Sans réponse : Prudence dans 5 h 12 »). |
| Origin lost meanwhile | Unchanged rules of return trips ([`010`](../010-troop-movement-combat/spec.md)): the return goes to the origin coordinates and the base saga handles a lost home. |

### Movement cap

The [`028`](../028-command-center-shelter/spec.md) rule, stated identically in every richness slice: every movement row of the player counts, except exchange convoys and their return trips ([`035`](../035-faction-exchange/spec.md)) and horde movements ([`053`](../053-world-events/spec.md)); a movement the player sends is checked at creation, and automatic return trips are counted but never checked. Here: an `explore` movement (plain or expedition) counts and is checked at creation; a **waiting expedition keeps counting** (its row stays) until the resolution deletes it and creates the return trip, which counts and is never checked. A trouvaille or plain explore returns at once as today.

### Resolving a choice

`POST /expedition/event/:site_event_id/choose { choice_id }`, or the expire job with the default choice. Under a row lock on `site_event` (`status = pending`, else `expedition:event-already-resolved`):

1. Check the choice exists (`expedition:invalid-choice`) and its `requires` against `profile_json` (`expedition:choice-unavailable`).
2. Pick one outcome of the choice by weight with `seed` (roll derived from `seed` + `choice_id`, so each choice's result was fixed at arrival and is reproducible in tests).
3. Apply its effects in order (table below), multiplying numbers by the site tier.
4. Write the `expedition` report, update `site_event` (`status = resolved` or `expired`, `choice_id`, `outcome_json`, `resolved_at`).
5. Unless every unit died: `createReturnBaseTrip` with the surviving troops, the recruits and the carried resources (`schedule: 'always'`). The return is classified `return` (045). If every unit died, the movement row is deleted.
6. Emit `expedition:event-resolved` (and `journal:fragment-added` per fragment, `site:updated` for private site changes, `world:sites-updated` when a public site depleted).

### Effects

| Effect | Data | Rule |
| --- | --- | --- |
| `resources` | `{ plastic?, mushroom?, plasma?, water? }`, each `[min, max]` integers | Rolled uniformly, × tier reward multiplier, then **capped by the expedition's transport capacity** using `resource_transport_weight` (water weighs 2), in the order plastic → mushroom → plasma → water. Left-behind amounts are listed in the report (« Vos troupes ont dû laisser 420 plastique sur place »). Delivered by the return trip (base saga deposits up to warehouse capacity, as today). |
| `fragment` | `{ id }` or `{ lore: 'before' \| 'last_years' }` or `{ chain_start: 'any' \| ChainId }` | Adds a Journal entry. `lore`: a random not-yet-owned fragment of that arc whose `conditions` hold. `chain_start`: the first fragment of a chain the player has not started (`any`: the player's faction-flavoured chain weighs ×2, see 051). Duplicate or nothing left → converted to `FRAGMENT_DUPLICATE_WATER` (**25** water × tier) with « Ce document, vous le connaissez déjà. ». |
| `reveal_site` | `{ chain, step, anchor }` | Creates the private `trace` (or `dig` for the last step of an excavation chain) site of that step for this player; the fragment granted by the same outcome references it. |
| `troop_loss` | `{ ratio, roles? }` | Each eligible stack loses `floor(count × ratio × tier loss multiplier)` (ratio capped at 1); if the total is 0 and `ratio > 0`, the largest eligible stack loses 1. |
| `skirmish` | `{ guardians: [{ code, count }], strategy?, on_win: Effect[], on_loss: Effect[] }` | `CombatService.simulateBattle` with the expedition's troops (all roles, as an attacker snapshot with the player's Arsenal modifiers, [`027`](../027-military-economy-technologies/spec.md)) against guardian stacks (counts × guardian multiplier; codes are existing units of any faction used as flavour, e.g. Ash Liturgy `penitent_horde` for cultists, Singularity `war_machine` for lab security machines, Confédération `legionnaire` for a village militia); attacker strategy = `strategy` or `balanced`, guardians `balanced`. Expedition losses = the simulation's losses. Attacker win → `on_win`, else `on_loss`. The round summaries go into the report. |
| `recruits` | `{ role, count: [min, max] }` | Adds units of the **player's faction** unit having that role (`troop_faction` × `troop_role`, e.g. a Symbiose `scout`) to the returning troops. Roles allowed: `scout`, `carrier`, `founder`, `cultivator`, `salvager`. |
| `deplete_site` | — | Sets the public site's `visits_left` to 0 (« Le bunker s'effondre derrière vous. »). |
| `reveal_area` | `{ radius }` (1–4) | Marks the cells of the Manhattan disc around the site as explored for the player (`exploration.exploreCells`) and calls [`048`](../048-battle-wreckage/spec.md)'s `revealWreckage({ player_ids: [owner], cell_ids: <disc>, seen_at, source: 'exploration' })` (« Du haut de la tour, vous voyez loin »). |
| `delay` | `{ minutes }` | The return trip starts `minutes` later (troops held, scaled by `GAME_TIME_SCALE`). |
| `relic_dig` | `{ relic }` | Only in dig events: claims a relic copy through `RelicExcavationPort.dig` ([`050`](../050-relics/spec.md) « Excavation »; a stub answering `none_left` until 050 ships). |
| `nothing` | — | Text only. |

Every outcome has a French `text` shown in the report and the dialog result.

### Trouvailles

A small pool (`site_type: 'trouvaille'`, 6 events in 051) of one-outcome-list events with **no choice**: resolved at arrival with the same effect engine (no `skirmish`, no `reveal_site`). They make plain explores worth sending without blocking the troops.

## 3. Journal and story chains

### Arcs

| Arc | Content | Unlock |
| --- | --- | --- |
| `before` « Le monde d'avant » | Loose lore fragments about the old layer: our own era (Ostrel's data centres and AI labs, ads, chats, weather bulletins, the rising heat) | From the start |
| `last_years` « Les dernières années » | Loose fragments about the Collapse years (VARGA-7, the Projet Voile, blackouts, the night of the Collapse) | Fragment `conditions`: own ≥ 4 `before` fragments or ≥ 2 steps of any chain |
| One per relic (6) | The relic's story chain, 5–7 fragments | First fragment from a `chain_start` outcome |
| `world` « Chroniques du monde » | Shared entries unlocked for everyone by story world events ([`053`](../053-world-events/spec.md)) | Shown once the first entry is unlocked; not counted in `fragments_found` |

Progress per arc = owned / total fragments (« 3 / 7 »). A chain shows its **current step** and the location of its open trace or dig site.

### Chain flow

```
public site event ──(chain_start)──► fragment 1  ── reveals ──► trace site 2 (private)
trace site 2 event ──────────────► fragment 2  ── reveals ──► trace site 3
   …
last fragment ── rebuild chain  ──► « schéma complet » : rebuild unlocked at the Reliquaire (050)
              └─ excavation chain ─► dig site (private) ── dig event ──► relic copy (050)
```

- A **trace event** is authored per step (one event, not drawn from a pool). Its non-`leave` choices always lead to the fragment, possibly after a cost (losses, skirmish); a lost skirmish keeps the site so the player can come back stronger. `leave` keeps the site.
- A player progresses one step at a time per chain; several chains can be in progress.
- `chain_progress (player_id, chain_id, step, status)` with `status` `in_progress` / `completed`; `completed` when the last fragment is owned (rebuild chains) or the dig succeeded (excavation chains).

### Story quests and objectives ([`052`](../052-quests-and-achievements/spec.md))

Quest definitions (`STORY_QUESTS`) are authored in [`051`](../051-lore-and-story-content/spec.md); the engine is 052's. This slice provides:

| 052 contract | Implementation here |
| --- | --- |
| `ObjectiveRecorder.count({ player_id, counter, delta })` | In the arrival / resolution transactions: `sites_explored` (+1 when an expedition arrives at a site and draws an event), `site_events_resolved` (+1 per resolution, timeout included), `fragments_found` (+1 per new fragment, duplicates excluded), `story_chains_completed` (+1 when `chain_progress` becomes `completed`; the only place this counter is incremented). |
| `StoryStatePort` (`app/port/story-state.ts`) | `hasFragment({ player_id, fragment_id })` (`journal_fragment`), `hasVisitedSite({ player_id, site_code })` with `site_code` = a public type (`bunker`, any visit of that type, from `site_visit` ⋈ `site`) or a chain site `<chain_id>.<step>` (resolved step events), `fragmentCount({ player_id, arc })` for the `story:fragment_count:<arc>` metric used by [`051`](../051-lore-and-story-content/spec.md), `holdsRelic({ player_id, relic_code })` answered by [`050`](../050-relics/spec.md) (`false` until it ships). |
| `startStoryQuest({ player_id, quest_code, at })` | Called in the same transaction when a chain starts (fragment 1 granted) with the `order` 1 quest of chain code `chain_<chain_id>` (e.g. `chain_mother_compass_01`), and when the first fragment of a lore arc is found with the `order` 1 quest of `lore_<arc>` (e.g. `lore_before_01`); 052 starts the next ones on claim. No quest defined (before 051) → nothing happens. |
| `StoryGrantPort.grant({ player_id, grants })` (`app/port/story-grant.ts`) | `fragment` → grants that fragment (same rules as the `fragment` effect, chain fragments only if they are the player's next step); `site_reveal` → `reveal_site` for `<chain_id>.<step>` if it is the player's next step. Anything else is ignored and logged. |

Plus the app events `journal:fragment-added` / `expedition:event-resolved` and a `JournalService.getProgress(player_id)` query (arc counts, chain steps).

### World events ([`053`](../053-world-events/spec.md))

| 053 need | Implementation here |
| --- | --- |
| Story effect `spawn_sites { site_type, count, region? }` | `spawnSite({ type: site_type, count, region? })` (`app/command/site/spawn.ts`): public sites with the normal spawn rules inside the region (whole world when omitted); fewer when no cell qualifies. Also used by relic world effects (050, `spawn_sites` with a radius around the holding city as `region`). |
| Story effect `unlock_journal_entry` | Inserts a `world_journal_entry (entry_code, unlocked_at)` row; the entry is a fragment of arc `world` (« Chroniques du monde »), visible in **every** player's Journal from then on (no per-player row, no `journal:fragment-added`; 053 announces it). |
| « Résurgence » | Through [`050`](../050-relics/spec.md)'s `RelicWorldPort` (`surfaceSite` creates a `surfacing` site here, `endSurfacing` deletes it). |

## 4. Content data format

### Files

```
apps/server/src/content/
  exploration/
    site-types.ts            SiteTypeDefinition[] (names, descriptions, terrain, visits, tier weights, spawn weight)
    events/<site_type>.ts    SiteEventDefinition[] per public site type, + trouvaille.ts
    chains/<chain_id>.ts     ChainDefinition (steps, trace events, fragments, dig event)
    fragments/{before,last_years}.ts  FragmentDefinition[] (loose lore)
    index.ts                 registries (Map by id) built once at import
    schema.ts                types below
    content.spec.ts          validation tests
```

TypeScript (not JSON): type checking at build time, no file loading at runtime, bundled by vite; imported through the `#content/*` alias of `apps/server/package.json` (created by [`052`](../052-quests-and-achievements/spec.md), the first slice in the build order to need it). The web never imports content: texts come through the API.

### Schema

```ts
export type Stance = 'bold' | 'careful' | 'leave'
export type ArcId = 'before' | 'last_years' | 'world' | ChainId
export type ChainId = 'mother_compass' | 'strain_heart' | 'rampart_key' | 'first_ash_censer' | 'ostrel_prism' | 'varga_eye'

export interface Range { 0: number, 1: number }   // [min, max], integers, min ≤ max

export type Condition =
  | { kind: 'faction', in: FactionCode[] }
  | { kind: 'fragment_owned', id: string }
  | { kind: 'fragment_count', arc: ArcId, min: number }
  | { kind: 'chain_step', chain: ChainId, min: number }
  | { kind: 'troops_role', role: TroopRole, min: number }        // on the arrival profile
  | { kind: 'combat_attack', min: number }                       // on the arrival profile

export type Effect =
  | { kind: 'resources', plastic?: Range, mushroom?: Range, plasma?: Range, water?: Range }
  | { kind: 'fragment', id: string } | { kind: 'fragment', lore: 'before' | 'last_years' } | { kind: 'fragment', chain_start: 'any' | ChainId }
  | { kind: 'reveal_site', chain: ChainId, step: number, anchor: AnchorRule }
  | { kind: 'troop_loss', ratio: number, roles?: TroopRole[] }
  | { kind: 'skirmish', guardians: { code: TroopCode, count: number }[], strategy?: CombatStrategy, on_win: Effect[], on_loss: Effect[] }
  | { kind: 'recruits', role: TroopRole, count: Range }
  | { kind: 'deplete_site' }
  | { kind: 'reveal_area', radius: number }
  | { kind: 'delay', minutes: number }
  | { kind: 'relic_dig', relic: RelicCode }
  | { kind: 'nothing' }

export interface AnchorRule { distance: Range, terrain?: CellType[], direction?: 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w' | 'nw' }

export interface OutcomeDefinition { id: string, weight: number, text: string, effects: Effect[] }

export interface ChoiceDefinition {
  id: string                 // unique within the event
  stance: Stance
  label: string              // « Forcer la porte blindée »
  hint?: string              // « Risqué, mais le stock est peut-être intact »
  requires?: Condition[]     // unmet → shown disabled with requirement_text
  requirement_text?: string  // « Il faut au moins 1 unité de combat »
  outcomes: OutcomeDefinition[]
}

export interface SiteEventDefinition {
  id: string                 // 'evt.bunker.01'
  site_type: SiteTypeCode | 'trouvaille'
  title: string              // « La porte qui respire »
  text: string               // the scene
  weight: number             // draw weight among the type's events
  conditions?: Condition[]
  choices: ChoiceDefinition[] // 2–3 for site events; exactly 1 implicit choice (`id: 'auto'`) for trouvailles
}

export interface FragmentDefinition {
  id: string                 // 'frag.before.3', 'frag.ostrel_prism.2'
  arc: ArcId
  order: number              // display order in the arc
  title: string
  source: string             // « Journal de bord, Dr. I. Varga » — kind of document
  text: string               // may contain {x} {y} {direction} {distance} in chain fragments
  conditions?: Condition[]   // for lore fragments drawn at random
}

export interface ChainStepDefinition {
  step: number               // 1-based; step 1 has no site (its fragment comes from chain_start)
  fragment_id: string
  site_type?: 'trace' | 'dig'  // the site revealed BY this step's fragment, for step + 1 (absent on the last rebuild step)
  site_name?: string         // « Château d'eau effondré »
  event?: SiteEventDefinition  // the authored event at the site revealed by the previous step (steps ≥ 2, and the dig)
}

export interface ChainDefinition {
  id: ChainId
  relic: RelicCode
  acquisition: 'rebuild' | 'excavate'
  title: string              // « La Boussole-Mère »
  faction_flavour: FactionCode | null
  steps: ChainStepDefinition[]
  dig_event?: SiteEventDefinition   // excavation chains only (contains relic_dig)
}
```

### Validation tests (`content.spec.ts`)

| Check | Rule |
| --- | --- |
| Ids | Unique per family; patterns `evt.<type>.<nn>`, `frag.<arc>.<n>`, choice / outcome ids unique within their parent |
| References | Every `fragment.id`, `chain_start` chain, `reveal_site.chain/step`, `troop` code (guardians: any existing `combat`-role unit), `relic` code exists |
| Choices | Site events: 2–3 choices, at most one per stance, at least one `careful` or `leave` without `requires`; trouvailles: exactly one implicit choice |
| Weights | Positive integers; each choice has ≥ 1 outcome |
| Numbers | Ranges `min ≤ max`, non-negative; `troop_loss.ratio` in ]0, 0.6] (≤ 0.9 inside `skirmish.on_loss`); resource maxima within `CONTENT_RESOURCE_MAX` (tier-1 plastic / mushroom 1 500, plasma 600, water 200) |
| Chains | Steps contiguous from 1; 5–7 fragments per chain (an excavation chain may grant its last fragment from the dig event, alongside `relic_dig`; it counts); each step ≥ 2 has an event whose every non-`leave` choice can reach the step's fragment (directly or via `skirmish.on_win`); last step of an excavation chain reveals a `dig` site; the dig event contains `relic_dig` for the chain's relic |
| Reachability | Every chain has ≥ 1 `chain_start` source (`'any'` counts for all) in public events; every lore fragment is reachable by a `lore` outcome given its conditions |
| Coverage | Every public site type has ≥ 3 events; ≥ 40 site events in total (trouvailles included) |
| Texts | Non-empty, French typography (`« »` with non-breaking spaces, `’` accepted), length limits of [`051`](../051-lore-and-story-content/spec.md) (scene ≤ 450, choice label ≤ 40, hint ≤ 90, outcome ≤ 300, fragment ≤ 900 characters); placeholders only in chain fragments that reveal a site |
| Effects | `relic_dig` only in dig events; `reveal_site` only in chain step events or with `chain_start` |

### Content changes while events are pending

`site_event` stores `event_id` only. If an id disappears in a deployment, a pending event resolves as « Le terrain a changé ; vos troupes rentrent. » (no effect) on choose or expire. Fragments already owned stay even if their definition is removed (the stored `rendered_text` and the title copy in `journal_fragment` keep them readable).

## 5. API

All routes require auth; shapes in `packages/api-client/src/endpoints/{world,expedition,journal}/`.

### `GET /world/sites` (new)

All sites visible to the viewer (≈ 80 public + a few private), no bounds.

```ts
export type SiteKind = 'public' | 'trace' | 'dig' | 'surfacing'

export interface WorldSite {
  id: string
  kind: SiteKind
  type: SiteTypeCode | 'trace' | 'dig'      // surfacing sites use 'dig'
  name: string                 // « Bunker effondré », or the chain's site_name
  coordinates: Coordinates
  tier: 1 | 2 | 3 | null       // null for private sites
  visits_left: number | null   // public only
  visited_by_me: boolean       // public: the viewer already used their visit
  expires_at: number | null    // public only
  chain: { id: ChainId, title: string, step: number } | null   // private only
  relic: { code: RelicCode, name: string } | null              // surfacing only
  has_my_expedition: boolean   // an own expedition is en route or waiting here
}

export interface WorldSitesDataResponse { sites: WorldSite[] }
```

Web query key `['world', 'sites']`, `staleTime` 60 s, invalidated on `world:sites-updated`, `site:updated`, `expedition:event-resolved`, `troop:movement-finished`.

### `GET /expedition/event` (new)

The viewer's **pending** site events (usually 0–3) for the badge, the movements page and the dialog.

### `GET /expedition/event/:site_event_id` (new)

```ts
export interface ExpeditionEventView {
  id: string
  status: 'pending' | 'resolved' | 'expired'
  site: { id: string, kind: SiteKind, name: string, type: string, tier: 1 | 2 | 3 | null, coordinates: Coordinates }
  movement_id: string | null
  arrived_at: number
  expires_at: number
  event: { title: string, text: string, image: string }      // image = site type art path (047)
  choices: {
    id: string
    stance: Stance
    label: string
    hint: string | null
    available: boolean
    requirement_text: string | null
  }[]
  default_choice_id: string
  troops: { code: TroopCode, count: number }[]
  transport_capacity: number
  /** Present once resolved. */
  result: { choice_id: string, text: string, report_id: string } | null
}
```

Errors: `expedition:event-not-found`, `expedition:event-not-owner`.

### `POST /expedition/event/:site_event_id/choose` (new)

Body `{ choice_id: string }` → `ExpeditionEventView` (resolved). Errors: above + `expedition:event-already-resolved`, `expedition:invalid-choice`, `expedition:choice-unavailable`.

### `GET /journal` (new)

```ts
export interface JournalDataResponse {
  arcs: {
    id: ArcId
    title: string
    kind: 'lore' | 'chain'
    locked: boolean                    // last_years before its condition
    owned: number
    total: number
    chain: {
      relic: RelicCode
      acquisition: 'rebuild' | 'excavate'
      step: number                     // last owned step
      status: 'not_started' | 'in_progress' | 'completed'
      open_site: { id: string, name: string, coordinates: Coordinates } | null
    } | null
    fragments: { id: string, order: number, title: string, acquired_at: number, unread: boolean }[]
  }[]
  unread_count: number
}
```

### `GET /journal/fragment/:fragment_id` (new)

`{ id, arc, title, source, text, acquired_at, site_event_id, relic_hint: RelicCode | null }` (the stored rendered text); marks it read. `journal:fragment-not-owned` otherwise. Not-owned fragments are never sent (no titles leak: locked slots show « ??? »).

### Changed endpoints

| Endpoint | Change |
| --- | --- |
| `POST /troop/movement`, `POST /troop/movement/estimate` | Optional `site_stance`. Error `site:already-visited`. Estimate response gains `site: { id, name, kind, tier } \| null` for the destination. |
| `GET /troop/movement`, `GET /troop/movement/:movement_id` | Each movement gains `site: { id, name, kind } \| null` and `site_event: { id, status, expires_at } \| null`. |
| `GET /world/cells` (1 × 1 destination read of the wizard) | Gains `sites: WorldSite[]` in bounds (same visibility). |
| `GET /communication/report/:report_id` | Adds `expedition` for `type = expedition` (below). |

### Admin ([`021`](../021-admin-operator-tools/spec.md), admin middleware)

| Route | Effect |
| --- | --- |
| `GET /admin/sites` | All sites (public and private, with owners), pending events count, target count. |
| `POST /admin/sites/spawn` | `{ type?, x?, y?, tier? }` — spawns one public site (random when omitted). |
| `DELETE /admin/sites/:site_id` | Removes a site; pending events on it resolve as « Le terrain a changé ». |
| `POST /admin/expedition/event/:id/resolve` | `{ choice_id? }` — resolves now (default choice when omitted), for support. |

## 6. Reports and realtime

### `expedition` report

New `ReportType.EXPEDITION = 'expedition'` (« Rapport d'expédition »), one per resolved site event or trouvaille, written in the resolution transaction. Base row: `origin` / `destination` of the movement, `troops` = **losses** (as battle reports do), `resources` = what is carried home. Metadata row `report_expedition` (`report_id` PK, `site_event_id`, `metadata_json`):

```ts
{
  site: { kind, type, name, tier, coordinates },
  event: { id, title, text },
  choice: { id, stance, label, by: 'player' | 'timeout' } | null,   // null for trouvailles
  outcome: { id, text },
  resources_found: Resource, resources_left_behind: Resource,
  losses: { code, count }[], recruits: { code, count }[],
  fragments: { id, title, arc }[],
  revealed_site: { id, name, coordinates } | null,
  skirmish: { winner: 'attacker' | 'defender' | 'draw', guardians: { code, count }[], round_summaries } | null,
  relic: { code, name, result: 'claimed' | 'none_left' } | null,     // dig events (050)
  wreckage_seen: Resource | null,                                   // 048, on the destination cell
  coefficients_revealed: boolean
}
```

Plain explores keep the `exploration` report. Reports follow the 30-day read cleanup; the Journal keeps fragments independently.

### WebSocket ([`017`](../017-realtime-websocket/spec.md))

| `AppEvent` | Payload | To |
| --- | --- | --- |
| `expedition:event-pending` | `site_event_id`, `site_name`, `coordinates`, `expires_at` | The owner, at arrival |
| `expedition:event-resolved` | `site_event_id`, `report_id`, `by` (`player` \| `timeout`) | The owner |
| `journal:fragment-added` | `fragment_id`, `arc`, `title` | The owner |
| `site:updated` | `site_id` | The owner of a private site (created, relocated, removed) |
| `world:sites-updated` | — | Every connected player, throttled in `ws.ts` to once per 10 s (like `exchange:book-updated`) |

Web listener `modules/expedition/ws-listener.ts`: toast « Vos troupes attendent vos ordres — Bunker effondré (42, 57) » with « Décider » (opens the dialog), toast « Nouveau fragment : “Inventaire du niveau −3” » with « Lire » (opens the Journal), invalidations listed in the API section.

## 7. Persistence

Migration `00027_exploration_sites` (fourth in the implementation order, after `00026_objectives`):

| Table / column | Definition |
| --- | --- |
| `site` | `id uuid pk`, `kind text` (`public` \| `trace` \| `dig` \| `surfacing`), `type text`, `cell_id uuid fk cell`, `x int`, `y int`, `tier smallint null`, `visits_left smallint null`, `owner_player_id uuid null fk player on delete cascade`, `chain_id text null`, `chain_step smallint null`, `relic_code text null` (`surfacing`), `world_event_id uuid null` (`surfacing`, 053; no foreign key, the table comes later), `spawned_at timestamptz`, `expires_at timestamptz null`, `depleted_at timestamptz null`; index `(x, y)`; partial index on `kind = 'public' and depleted_at is null`; unique `(owner_player_id, chain_id) where kind <> 'public'` (one open private site per chain) |
| `site_visit` | `site_id uuid fk site on delete cascade`, `player_id uuid`, `visited_at timestamptz`; pk `(site_id, player_id)` |
| `site_event` | `id uuid pk`, `player_id uuid`, `site_id uuid null fk site on delete set null`, `site_snapshot_json jsonb` (kind, type, name, tier, coordinates), `movement_id uuid null`, `event_id text`, `seed bigint`, `profile_json jsonb`, `status text`, `default_choice_id text`, `choice_id text null`, `choice_by text null`, `outcome_json jsonb null`, `created_at`, `expires_at`, `resolved_at timestamptz null`; index `(player_id, status)` |
| `journal_fragment` | `player_id uuid`, `fragment_id text`, `arc text`, `title text`, `rendered_text text`, `site_event_id uuid null`, `acquired_at timestamptz`, `read_at timestamptz null`; pk `(player_id, fragment_id)` |
| `chain_progress` | `player_id uuid`, `chain_id text`, `step smallint`, `status text`, `started_at`, `completed_at null`; pk `(player_id, chain_id)` |
| `world_journal_entry` | `entry_code text pk`, `world_event_id uuid null` (no foreign key, 053 comes later), `unlocked_at timestamptz` |
| `report_expedition` | `report_id uuid pk fk report on delete cascade`, `site_event_id uuid`, `metadata_json jsonb` |
| `movement.site_id` | `uuid null` (no fk: the site may be deleted while in flight) |
| `movement.site_stance` | `text null` |
| `movement.site_event_id` | `uuid null` |

Repositories: `site`, `site_event`, `journal`, plus `report.createExpeditionReport`. Kysely types regenerated (`db:codegen`).

Jobs: `world.sites.maintain` (recurring 30 min, singleton), `expedition.event-expire` (one per site event, idempotent).

## 8. Map and movements UI

### Map ([`044`](../044-world-map-revamp/spec.md))

| Item | Spec |
| --- | --- |
| Layer | New layer « Sites » (toggle in the toolbar, **on** by default; `layers` token `sites`), drawn between `overlay` and `markers` as one `Konva.Shape`. |
| Public marker | Rounded square, 34 % of the cell, `site` colour token (new, ochre, distinct from the five relation colours), with a vector icon per type (door for `bunker`, truck for `convoy`, broken tower, flask, leaf, crate, flame, droplet). Tier pips (1–3 dots) under it from zoom level 1 to 4. Visited by me → 50 % opacity. |
| Private marker | Same square with a **gold double outline** and a « ✦ »; dig site: a pick icon. Visible to the owner only. |
| Surfacing marker | Pick icon in a pulsing ochre ring, visible to everyone, with the world event countdown in the hover card (« Résurgence — L'Œil de Varga — 2 j 3 h »). |
| Waiting expedition | The movement dot stays on the destination with the label « Sur site » (instead of an ETA). |
| Hover card | Name, « Danger ●●○ », « Fouilles restantes : 2 », « Disparaît dans 2 j 4 h », « Déjà fouillé » when relevant; private: « Récit : La Boussole-Mère — étape 3 ». |
| Cell menu | Cells with a site gain **« Explorer le site »** → `explore` (disabled « Déjà fouillé » after the player's visit; hidden on the route location's own cell). Explored empty cells keep « Fouiller la case » (`explore`, wreckage search, added by [`048`](../048-battle-wreckage/spec.md)). `mapCellActions` gating extended accordingly. |
| Drawer | « Détails » shows a site block: art (128 px), name, type description (051), tier, visits, expiry, own pending expedition (« Vos troupes attendent : Décider ») and the « Explorer le site » action. |
| Minimap | Private sites as gold dots; public sites are not drawn (density). |
| Legend | « Sites d'intérêt » entry with the icon set and the private outline. |

### Send wizard ([`045`](../045-movements-revamp/spec.md))

- `useDestinationInfo` reads `sites` from the 1 × 1 `/world/cells`; the cell preview reads « Site : Bunker effondré — Danger ●●○ — 2 fouilles restantes ».
- Action matrix: « Explorer » stays available on explored `empty` cells (« Fouiller la case », since [`048`](../048-battle-wreckage/spec.md)) and becomes available on any cell with a visible site, labelled **« Explorer le site »** when there is one.
- With a site, step 2 shows a **« Consigne si vous ne répondez pas »** segmented control: « Prudence » (default) / « Audace » / « Se retirer », with the help line « Vos troupes attendront vos ordres sur place jusqu'à 6 h. ».
- Step 3 warnings: « Les troupes restent sur le site jusqu'à votre décision et comptent dans vos mouvements. » (info); « Aucun transporteur : capacité de transport limitée à X. » (info when capacity < 1 000); « Vous avez déjà fouillé ce site. » (blocking).

### Movements page

« Sortants » rows with `site_event.status = pending` show the badge « En attente d'ordres », the countdown to `expires_at` and a button « Décider ». The details page shows the site and a link to the event.

### Expedition dialog

Route `/expedition/$siteEventId` (empire-wide, rendered as a modal over the current page, also reachable from toasts, the map drawer, the movements page and the report):

```
┌──────────────────────────────────────────────────────────┐
│ [art 128]  BUNKER EFFONDRÉ · Danger ●●○ · (42, 57)       │
│            La porte qui respire                          │
│ Scene text…                                              │
│                                                          │
│ Vos troupes : 12 Éclaireurs, 4 Transporteurs (cap. 4 800)│
│                                                          │
│ [ Audace ]   Forcer la porte blindée                     │
│              Risqué, mais le stock est peut-être intact  │
│ [ Prudence ] Passer par la gaine d'aération              │
│ [ Se retirer ] Laisser le bunker à d'autres              │
│                                                          │
│ Sans réponse : Prudence dans 5 h 12                      │
└──────────────────────────────────────────────────────────┘
```

Choices are buttons with the stance as a tag (`danger` / `amber` / neutral tones of 040); unavailable choices are disabled with their `requirement_text`. After choosing, the dialog shows the outcome text, the losses, the loot and the fragments with « Lire dans le Journal » and « Voir le rapport ».

### Journal

Empire entry **« Journal »** in the left column ([`041`](../041-app-shell-navigation/spec.md)) after « Rapports », badge = `unread_count`. Route `/journal`:

| Area | Content |
| --- | --- |
| Arc list (left) | Lore arcs then chain arcs, each with progress « 3 / 7 », a status (« Piste ouverte », « Schéma complet », « Relique exhumée ») and a locked state « ??? » for `last_years` before its condition and for chains not started. |
| Arc page (right) | Ordered fragment slots: owned → title + source + date (unread dot), not owned → « Fragment manquant ». For chains: the open site with « Voir sur la carte » (map link `?x&y`), and the relic block of [`050`](../050-relics/spec.md) (rebuild progress or dig site). |
| Fragment reader | Title, source line in small caps, text in a readable column (max 65 ch, `text-body`), « Fragment suivant ». |

### Reports

`modules/communication/report/expedition-details.tsx`: header (site, event title), choice made (« par défaut » when by timeout), outcome text, found / left-behind resources, losses and recruits with `EntityThumb`, skirmish round table reused from battle details, fragments with links, revealed site with map link.

### Dashboard ([`042`](../042-city-dashboard/spec.md))

The « Mouvements » card lists pending expeditions first with « Décider ».

## 9. System players

| Topic | Rule |
| --- | --- |
| Visiting sites | **No.** Their `explore` on a site cell is a plain explore (no visit, no event); the planner is unchanged. |
| Seeing sites | Not needed; the empire snapshot does not read sites. |
| Ash Liturgy | Appears **in content** (Autel des cendres scenes, guardian skirmishes with Ash Liturgy unit codes) without involving the Harrow player. Relic dig guardians: [`050`](../050-relics/spec.md). |
| Settling | AI `base` / settle intents avoid public site cells (filter in `expansion-cell` candidate scoring) so they never hit `site:cell-has-site`. |

## 10. Anti-abuse

| Risk | Rule |
| --- | --- |
| Client-side outcomes | None: the client only sends `choice_id`. Weights, outcomes and the seed never leave the server. |
| Re-rolling | The seed is drawn once at arrival; each choice's outcome is a deterministic function of `(seed, choice_id)`. No retry endpoint. |
| Farming one site | One visit per player per public site; visits shared; lifetime 5 days. |
| Parking troops safe | Waiting troops cannot be attacked but also cannot defend; the 6 h timeout ends the wait. |
| Multi-tab double choose | Row lock + `status` check; the second call gets `expedition:event-already-resolved`. |
| Spying on others' chains | Private sites never appear in another player's responses; relocation on settlement is silent to the founder. |
| Fragment trading / leaks | Fragments are per player; texts with coordinates are rendered for their owner. Sharing coordinates in chat is allowed — a trace site only works for its owner. |
| Random source | `RandomSource` port (`app/port/random.ts`, `crypto.randomInt` in production), injected in tests like the spy roll (030). |

## Testing

| Area | Cases |
| --- | --- |
| Spawner | Terrain per type; no city within 2 cells; spacing 4; never on settlements or other sites; target refill capped at 5 per run; expiry and depletion cleanup; boot fill. |
| Explore rules | Server still accepts any cell; wizard / map offer it on unexplored, explored empty and site cells; `site:already-visited` at create and at arrival; depleted site → plain explore with note; system player → plain explore. |
| Arrival | Visit consumed under lock (two arrivals on the last visit: one event, one plain explore); event drawn among conditions; variety exclusion; profile snapshot; pending row, job scheduled, WS emitted; no return trip. |
| Trouvailles | 12 % roll with injected random; resolved at once; `expedition` report instead of `exploration`. |
| Resolution | Player choice; timeout with stance, fallback order; unavailable choice refused; deterministic outcome per `(seed, choice)`; double choose refused. |
| Effects | Resource ranges × tier; capacity cap order and water weight; left-behind amounts; troop loss rounding (min 1); all units dead → no return; skirmish win / loss paths with fixed stacks; recruits of the player's faction; deplete; delay; duplicate fragment → water. |
| Chains | `chain_start` picks an unstarted chain (faction ×2); `reveal_site` anchor ring / terrain / direction / widening; rendered placeholders; one open private site per chain; relocation on outpost and city creation; step event always reaches the fragment; lost skirmish keeps the site. |
| Journal | Progress counts; `last_years` lock; unread / read; not-owned fragment refused; nothing leaks for locked slots. |
| Content | Every rule of [Validation tests](#validation-tests-contentspects) on the real content. |
| API | Shapes of `/world/sites` (visibility of private sites, `visited_by_me`), `/expedition/event*`, `/journal*`; movement list fields. |
| Reports | `expedition` metadata per effect; battle-like losses in `troops`. |
| Web | Map site layer and gating; wizard stance control and warnings; dialog choices, disabled reasons, countdown, result; Journal arcs and reader; report details; toasts. |

## Out of scope

- New movement actions (`search`, `recover`): wreckage collection is [`048`](../048-battle-wreckage/spec.md)'s « Récupérer ».
- World event scheduling itself ([`053`](../053-world-events/spec.md)); this slice only offers `spawnSite`, the `world` Journal arc and (through 050) surfacing sites.
- Shared Journal or shared chains within an alliance.
- Runtime text generation, translations other than French, a content editor.
- System players running expeditions.
- Local resources per region (decision « Maybe later »).

## Spec cross-links to update on implementation

| Spec | Update |
| --- | --- |
| [`005`](../005-world-grid-visibility/spec.md) | `GET /world/sites`; sites on `/world/cells`; private site visibility. |
| [`010`](../010-troop-movement-combat/spec.md) | Redefined explore saga (expedition, trouvaille), `movement.site_id` / `site_stance` / `site_event_id`, waiting movements and the cap. |
| [`012`](../012-communication-reports/spec.md) | `expedition` report type and `report_expedition`. |
| [`016`](../016-system-controlled-players/spec.md) | System explores ignore sites; settle candidates avoid public sites. |
| [`017`](../017-realtime-websocket/spec.md) | Five new events and the `world:sites-updated` throttle. |
| [`021`](../021-admin-operator-tools/spec.md) | Site and expedition admin routes. |
| [`041`](../041-app-shell-navigation/spec.md) | « Journal » empire entry. |
| [`044`](../044-world-map-revamp/spec.md) | « Sites » layer, cell menu entries, drawer block, legend. |
| [`045`](../045-movements-revamp/spec.md) | Explore on explored cells and sites, stance control, waiting rows. |
| [`048`](../048-battle-wreckage/spec.md) | This slice calls `revealWreckage` (`cell_ids`) on arrival and for `reveal_area`; wreckage seen lives in the expedition report's `wreckage_seen`. |
| [`050`](../050-relics/spec.md) | `RelicExcavationPort.dig` for `relic_dig`; `StoryStatePort.holdsRelic`; `surfacing` sites through `RelicWorldPort`; `spawnSite` for relic world effects; Journal « Reliques » tab. |
| [`051`](../051-lore-and-story-content/spec.md) | Content data files under `#content/exploration/`. |
| [`052`](../052-quests-and-achievements/spec.md) | Counters, `StoryStatePort`, `StoryGrantPort`, `startStoryQuest` calls as shipped. |
| [`053`](../053-world-events/spec.md) | `spawn_sites` → `spawnSite`, `unlock_journal_entry` → `world` arc, surfacing sites (`RelicWorldPort.endSurfacing` at the event's end). |
| [`054`](../054-player-profiles/spec.md) | Journal progress never shown on profiles. |
| `CONTEXT.md` | Vocabulary above. |

> **Since [`048`](../048-battle-wreckage/spec.md) (implemented)**: `revealWreckage({ player_ids, cell_ids, seen_at, source })` exists in `app/command/wreckage/reveal.ts`; plain `explore` arrivals already call it for the destination cell and store the wreckage seen in the exploration report's `resources`. Expeditions and `reveal_area` call the same helper (source `exploration`), and the expedition report carries `wreckage_seen`. « Fouiller la case » already exists in the cell menu and the send wizard.

> **Since [`052`](../052-quests-and-achievements/spec.md) (implemented)**: call `Factory.getObjectiveRecorder().count` with `sites_explored`, `site_events_resolved`, `fragments_found`, `story_chains_completed` in the transaction of each fact; implement `StoryStatePort` (`app/port/story-state.ts`: `hasFragment`, `hasVisitedSite`, `fragmentCount`; today `EmptyStoryStatePort`) and `StoryGrantPort` (`app/port/story-grant.ts`, today `LoggingStoryGrantPort`), bind them in `Factory`, and call `startStoryQuest` (`app/command/objective/start-story-quest.ts`) inside the caller's transaction. Flip `SHIPPED_OBJECTIVE_FEATURES.exploration_sites` (`core/objective/constant/feature.ts`): Guide steps 11–12 open for players who reach them (players who already passed them keep them skipped) and « Fouilles » tasks become eligible.

## Implementation notes

- **Content** (`apps/server/src/content/exploration/`): `schema.ts` holds the types of [Schema](#schema) plus four additions: `ChainStepDefinition.anchor` (where the site revealed by a step's fragment appears, so `chain_start` and `StoryGrantPort` can reveal it without a `reveal_site` effect), `FragmentDefinition.relic_hint`, `SiteTypeDefinition` / `SiteTerrainRule` (`any`, `types`, `lake_or_shore`) and `WorldEntryDefinition`. `build.ts` has small builders (`outcome`, `leave`, `resources`, `lore`, `chainStart`, `skirmish`…). `index.ts` builds the registries once (`EXPLORATION_CONTENT`); `Factory.getExplorationContent()` serves them and tests swap a fixture pack (`app/test-support/exploration-content.ts`). `chains/index.ts` and `fragments/world.ts` export empty lists until slices 051 / 053. `validate.ts` runs every rule of [Validation tests](#validation-tests-contentspects) on any pack; the server runs it at boot and refuses to start on a problem (`expedition:invalid-content`), `content.spec.ts` runs it on the real pack plus the counts, coverage, tone (no « VARGA » / « Voile » in Act I texts, no calendar year) and balance checks (leave always safe, bold losses ≤ 25 % outside skirmishes, bold expected value ≥ careful at tier 1).
- **Lore draws**: the `last_years` arc is locked in code (`JournalService.isArcUnlocked`: 4 `before` fragments or 2 chain steps); a `lore: 'last_years'` effect falls back to `before` while the arc is locked or exhausted (051's « Act II; else before »), and `chain_start` without a startable chain (no chain ships yet) falls back to a `before` fragment; water only when both are exhausted.
- **Engine** (`core/expedition/`): `random.ts` (mulberry32 over FNV-1a of `seed:salt`; streams `draw`, `choice:<id>`, `anchor:<chain>:<step>`), `draw.ts` (conditions, variety exclusion of the last 3 events of the type, default choice order), `effects.ts` (pure `resolveOutcome` producing a plan: resources × tier, losses, skirmish through `CombatService.simulateBattle` with the owner's Arsenal modifiers, recruits of the owner's faction, fragments with duplicates → 25 water × tier, planned private sites, completed rebuild chains; `capCarriedResources` plastic → mushroom → plasma → water). The capacity used for the haul is the survivors' plus the recruits'. The seed is a 31-bit integer from `RandomSource` (`app/port/random.ts`, `CryptoRandomSource`).
- **Arrival** (`finishTroopExploreMovement` → `app/command/expedition/arrive.ts`): the cell is explored, its wreckage revealed and `explorations_finished` counted for every explore as before. A site that is gone or already searched (second expedition in flight) gives an `expedition` report with the note instead of the plain `exploration` report, so the note is readable; trouvailles and those notes have no `site_event` row (the report gets a fresh id). `sites_explored` is counted when an event is drawn; `site_events_resolved` on every resolution of a site event (trouvailles excluded).
- **Resolution** (`app/command/expedition/{resolve,finish}.ts`): `resolveSiteEvent` locks the row, checks owner / status / choice / requirements, picks the outcome with the `choice:<id>` stream and hands the plan to `finishExpedition` (story, reveal area, depletion, relic dig through `RelicExcavationPort`, troops, report, return trip delayed by `delay` minutes scaled by `GAME_TIME_SCALE`). A missing event id or an admin removal resolves as « Le terrain a changé ; vos troupes rentrent. ». The admin resolve without `choice_id` applies the default choice as a timeout (status `expired`).
- **Story** (`app/command/journal/grant.ts`): revealed sites are placed with `placeAnchoredSite` (ring, terrain, 90° cone, widening, then dropping direction and terrain) after deleting the chain's open private site; chain fragments render `{x} {y} {direction} {distance}` once. The map draws row 100 at the top, so north means a growing `y`. `startStoryQuest` is called only when `#content/quests/story` defines the `order` 1 quest of `chain_<id>` / `lore_<arc>`. `StoryStatePort.hasVisitedSite` reads `site_event` snapshots (they survive the site's deletion) rather than `site_visit ⋈ site`.
- **Sites** (`core/site/`, `app/command/site/`): `SiteWorld` keeps the grid, settlements and spacing marks in memory so a batch of spawns respects its own rules; `spawnSite` also serves admin spawns on a forced cell and the future `spawn_sites` (region = Chebyshev radius). `relocateSitesOnCell` runs after a temporary outpost is created, a city is settled and a first city is placed (any site kind; public sites are refused at `base` creation, so only a race reaches them). System players' `tryBase` blocks public site cells.
- **Movements**: waiting expeditions have no finish job; the list and get queries answer them with the site event's creation as `arrive_at`, plus `site` / `site_event`. `MovementEntity` gained `site_id`, `site_stance`, `site_event_id` (`withSiteEvent`).
- **API additions** beyond the spec shapes: `WorldSite.description` and `pending_site_event_id`; `ExpeditionEventView.site.id` and `result.choice_id` / `report_id` may be null; `JournalFragmentDataResponse.order` and `next_fragment_id`; Journal arcs may be of kind `world`; `ReportExpeditionMetadata` adds `duplicate_fragments`, `revealed_cells`, `delay_minutes`, `site_depleted`, `return_movement_id` and `note`.
- **Web**: `modules/expedition/{hooks,translations,art,dialog,ws-listener,toast-content}`, `modules/journal/page.tsx` (arc list, arc page and reader in one module), `map/layers/sites.tsx`, `movement/send/stance.tsx`, `communication/report/expedition-details.tsx`, routes `/journal` (`?arc=&fragment=`) and `/expedition/$siteEventId`. The dialog is a page-level panel (« Fermer » goes back) rather than a modal over the previous page. Site art uses placeholders mapped in `expedition/art.ts` ([`047`](../047-original-artwork/spec.md) conventions); the API's `event.image` already names the final `/sites/<type>.png`.
- **Content shipped** ([`051`](../051-lore-and-story-content/spec.md) §2–§4): 8 site types, 34 site events and 6 trouvailles, 8 `before` and 8 `last_years` fragments, written from the outlines. Deviations from the outlines: `evt.convoy.05` « Démonter proprement » requires a salvager (700–1 000 plastic) since outcomes have no conditions; a few bold rewards were raised so bold ≥ careful in expected value (`bunker.03` plasma 200–350, `bunker.04` win 700–1 100 each, `convoy.04` 800–1 100, `convoy.05` 1 000–1 400, `tower.02` scouts 3–5 and a `before` fragment on the won skirmish, `laboratory.02` plasma 300–400, `laboratory.05` adds plasma 300–500 to the deep find, `grove.03` win 900–1 300).
- **Tests**: server — `content/exploration/content.spec.ts`, `core/site/placement.spec.ts`, `core/expedition/{effects,draw}.spec.ts`, `core/journal/service.spec.ts`, `app/command/expedition/expedition.spec.ts` (arrival, depletion, conditions, already searched, gone site, system player, trouvailles, resolution, requirements, double choose, timeout fallback, all dead, terrain changed, chain start → trace site → next step, duplicate water), `app/command/site/maintain.spec.ts`, `app/command/troop/movement/create-expedition.spec.ts`, `app/query/expedition/exploration-queries.spec.ts`, `adapter/exploration/story.spec.ts`, `adapter/database/repository/exploration-sites.spec.ts` (migration and SQL); in-memory world `app/test-support/expedition-world.ts`, empty repositories `app/test-support/exploration.ts` for older specs. Web — `expedition/{dialog,ws-listener}.test`, `journal/page.test.tsx`, `communication/report/expedition-details.test.tsx`, `movement/send/stance.test.tsx`, site cases in `map/cell-menu.test.ts`, `map/overlays.test.ts`, `movement/send/actions.test.ts`, `ui/nav/menu/index.test.tsx`.
- **Exercised** on a scratch copy of the local database (`eoneom_049_check`, dropped afterwards), server on port 3100 with `GAME_TIME_SCALE=500`: `00027` applied, 80 sites spawned at boot (all eight types, ash altars tier 2–3 only); an explore with stance `bold` to a grove waited with a pending event (default `bold`, movement listed with `site_event`), the careful choice resolved (683 mushroom found, 400 carried by 2 explorers, 283 left behind, report and return trip, visit consumed, counters moved), a second choose answered `expedition:event-already-resolved`, a second explore `site:already-visited`, a `base` on a site `site:cell-has-site`; `GET /journal` and `GET /admin/sites` answered; `down` then `up` of `00027` ran cleanly. The shared `eoneom` database was not migrated.

## Follow-ups

- **Art**: the ten `apps/web/public/sites/<type>.png` pictures of 051's briefs; placeholders until then.
- **Visual pass**: the map markers, drawer block, wizard stance control, dialog and Journal were checked through tests and the build only, not in a browser.
- **Relocated traces**: the Journal shows the open site's current coordinates, but not the « La piste s'est déplacée » line; the stored fragment text keeps the old coordinates.
- **Dig sites**: done in [`050`](../050-relics/spec.md) (`site.consolation_at`).
- **Content**: done — chains, relics and `RelicWorldPort` shipped with [`050`](../050-relics/spec.md), story quests (051 §7) and the world entries with [`053`](../053-world-events/spec.md).
- **Balance**: guardian strengths and the expected-value valuation of `content.spec.ts` are first-pass; tune with the combat simulator and play data.
- **Admin page**: the site and expedition routes have no admin UI yet.
- **Pending badge**: `GET /expedition/event` has no web consumer (movement rows and the map carry the pending state).

## Relics ([`050`](../050-relics/spec.md))

`RelicExcavationPort.dig({ player_id, relic_code, site, origin, at }) → { result: 'claimed' | 'none_left' | 'blocked', copy_id }` is bound to the relic engine (`adapter/exploration/relic-excavation.ts` → `app/command/relic/excavate.ts`): limits checked, copy claimed, placed in the origin city or the nearest city, dig or surfacing site deleted. An empty or blocked dig gives the consolation (plasma 500 + water 100) once per dig site (`site.consolation_at`, migration `00028_relics`), says so in the outcome text and keeps the site; the dig event's fragment still completes the story. `surfacing` sites play the chain's dig event without its fragment (`evt.<chain>.<nn>.surfacing`, built in `buildExplorationContent`). `StoryStatePort.holdsRelic` reads the copies. Resolution no longer writes back the id of a site it deleted (trace step done, relic dug). Relic `expedition_reward_multiplier` scales the resources found before the transport cap. The six chains of 051 §6 now exist, so `chain_start` grants chain fragments (the `before` fallback only when no chain is startable). Journal: « Reliques » tab and relic block on chain arcs.

## World events ([`053`](../053-world-events/spec.md))

Story effects use `spawnSite({ type, count, region })` and `JournalRepository.unlockWorldEntry`; the five « Chroniques du monde » entries `frag.world.1–5` ship in `content/exploration/fragments/world.ts` (051 §8). The first fragment of a chain or lore arc now starts a real story quest (051 §7).

## World generation ([`055`](../055-world-generation/spec.md))

Site rules map to the new terrains (bunker on hills, mountains, ruins; convoy on any road; tower on megacity or ruins; laboratory on data centres or megacity; grove on forest or marsh; depot on ruins or roads; ash altar on scorched plain, desert, dunes; spring next to a lake or on a river), always on passable cells. Chain anchors that required ruins accept ruins and megacities; forest anchors accept forest and marsh. The target is one public site per 125 land cells (about 900), refilled by a sixteenth of the target per run (at least 5). The boot refuses a world where a site type or chain anchor has no candidate cell (`siteRuleProblems`). Site guardians defend with the site's terrain multiplier.

## Guilds ([`056`](../056-guilds/spec.md))

The Fouilleurs see the likely outcome of each choice (`likely_outcome`) and their boost multiplies site rewards; « Fouilleur » units allow a second expedition on a public site and +25 % haul; Stratigraphie adds a chance of a loose lore fragment; the Cartothèque reveals private chain sites weekly. « Expédition commandée » copies the fragments found; « Repérage » reveals the cells around the explored one.

## Journal discovery ([`059`](../059-journal-discovery/spec.md))

The Journal now shows only what the player has discovered. `GET /journal` returns `visible`, `opened`, `relics_tab` and the discovered arcs only (a lore or chain arc once one of its fragments is owned, « Chroniques du monde » once an entry is unlocked), with `complete` and `found` instead of `locked`, `owned`, `total` and the chain `step`; chains are never `not_started`. The arc page lists owned fragments with gaps « … » computed from `order` (never « Fragment manquant » nor « x / y »), the « Journal » dock entry and `/journal` appear with the first fragment or world entry, the first one is announced on MONDE (« Un carnet s'ouvre… ») instead of « Nouveau fragment », and the first opening shows the page « Le carnet » (`player.journal_opened_at`, `POST /journal/opened`). The `last_years` lock (`JournalService.isArcUnlocked`) still gates draws.

## Evidence index

| Area | Paths |
| --- | --- |
| Content | `apps/server/src/content/exploration/{schema,build,index,site-types,validate}.ts`, `content/exploration/events/{bunker,convoy,tower,laboratory,grove,depot,ash_altar,spring,trouvaille}.ts`, `content/exploration/chains/index.ts`, `content/exploration/fragments/{before,last_years,world}.ts`, `content/exploration/content.spec.ts` |
| Domain | `apps/server/src/core/site/{type,service,placement,error}.ts`, `core/site/constant/{type,rules}.ts`, `core/expedition/{type,record,report,condition,draw,effects,profile,random,error}.ts`, `core/expedition/constant/{stance,rules}.ts`, `core/journal/{service,type,error}.ts`, `core/journal/constant/arc.ts`, `core/troop/movement/entity.ts`, `core/communication/value/report-type.ts`, `core/events.ts`, `core/objective/constant/feature.ts` |
| Commands / queries | `apps/server/src/app/command/troop/movement/{create,finish/explore,finish/base}.ts`, `app/command/expedition/{arrive,resolve,finish,story}.ts`, `app/command/journal/{grant,story-grant}.ts`, `app/command/site/{world,spawn,maintain,ensure,relocate,admin}.ts`, `app/command/city/settle.ts`, `app/command/player/{bootstrap,system/actions}.ts`, `app/query/world/{sites,get-cells}.ts`, `app/query/expedition/{view,admin}.ts`, `app/query/journal/overview.ts`, `app/query/troop/movement/{list,get,site,estimate}.ts`, `app/query/communication/report/get.ts`, `app/port/{random,relic-excavation}.ts`, `adapter/exploration/{random,relic-excavation,story-state,story-grant}.ts`, `adapter/factory.ts` |
| Persistence | `apps/server/src/adapter/database/migrations/00027_exploration_sites.ts`, `adapter/database/repository/{site,site-event,journal,movement,report,index}.ts`, `app/port/repository/{site,site-event,journal,report,generic}.ts`, `adapter/database/types.ts` |
| HTTP / WS | `apps/server/src/web/handler/{world/sites,expedition/index,journal/index,admin/sites/index}.ts`, `web/handler/troop/movement/{create,estimate,list,get}.ts`, `web/handler/{world/get-cells,communication/report/get}.ts`, `web/router.ts`, `web/ws.ts`, `app/event-bus.ts` |
| Jobs and boot | `apps/server/src/adapter/job-queue/exploration/{site-maintain,event-expire}.ts`, `adapter/job-queue/{index,job-queue,register-workers}.ts`, `app/port/job-queue.ts`, `index.ts` |
| API client | `packages/api-client/src/endpoints/{world/sites,expedition/*,journal/*,admin/sites}.ts`, `endpoints/troop/movement/{list,get,create,estimate}.ts`, `endpoints/{world/get-cells,world/index,communication/report/get,admin/index,index}.ts`, `types/report-expedition.ts`, `events.ts`, `index.ts` |
| Web | `apps/web/src/modules/expedition/*`, `modules/journal/page.tsx`, `modules/map/{layers/sites,cell-menu,drawer/cell,hover-card,legend,minimap,movements,layers/movements,search,toolbar,helper,page}.ts(x)`, `modules/movement/send/{actions,search,index,step-order,step-destination,stance,warning/index}.ts(x)`, `modules/movement/{api/destination,list/row,details/index}.ts(x)`, `modules/location/dashboard/movements-card.tsx`, `modules/communication/report/{expedition-details,details,translations}.tsx`, `modules/troop/hooks.ts`, `modules/auth/hooks.ts`, `helpers/error-translations.ts`, `ui/nav/menu/index.tsx`, `routes/journal.tsx`, `routes/expedition/$siteEventId.tsx`, `routeTree.gen.ts`, `vite.config.ts`, `tsconfig.json` |
| Art | placeholders in `apps/web/src/modules/expedition/art.ts` (final `apps/web/public/sites/<type>.png` pending) |
| Docs | `CONTEXT.md`, [`specs/README.md`](../README.md), cross-link sections in [`005`](../005-world-grid-visibility/spec.md), [`010`](../010-troop-movement-combat/spec.md), [`012`](../012-communication-reports/spec.md), [`016`](../016-system-controlled-players/spec.md), [`017`](../017-realtime-websocket/spec.md), [`021`](../021-admin-operator-tools/spec.md), [`041`](../041-app-shell-navigation/spec.md), [`044`](../044-world-map-revamp/spec.md), [`045`](../045-movements-revamp/spec.md), [`048`](../048-battle-wreckage/spec.md), [`050`](../050-relics/spec.md), [`051`](../051-lore-and-story-content/spec.md), [`052`](../052-quests-and-achievements/spec.md), [`053`](../053-world-events/spec.md), [`054`](../054-player-profiles/spec.md) |

## Assumptions (confirm on review)

| # | Assumption |
| --- | --- |
| 1 | **Redefine `explore`** rather than add a new action: one verb for players, no new `MovementAction` across server / client / AI, and the decision says sites replace the plain explore value. Explore stays usable for coefficients and, with 048, wreckage search. |
| 2 | **Troops wait at the site** with a 6 h timeout and a pre-set stance, rather than choosing before sending: the scene must be read before choosing for the stories to work, and movements already take real time. The waiting movement counts toward the cap (a deliberate cost) until its return trip, which counts but is never checked, as in every richness slice. |
| 3 | 6 h timeout, not scaled by `GAME_TIME_SCALE`; site lifetime, respawn and `delay` are scaled. |
| 4 | Public sites are visible to everyone regardless of fog; private sites to their owner only. |
| 5 | ≈ 80 public sites, 3–5 visits each, **one visit per player per site**, 5-day lifetime, refill 5 per 30 min. |
| 6 | Tier multipliers ×1 / ×3 / ×8 on rewards, ×1 / ×1.5 / ×2 on losses, ×1 / ×2.5 / ×6 on guardians. |
| 7 | Found resources travel home on the return trip within transport capacity (water weighs 2); the excess is lost. |
| 8 | Skirmishes use the pure combat engine instantly against authored stacks of existing system-faction units; no battle row and no Harrow involvement. |
| 9 | 12 % « trouvaille » chance on plain explores (no site), resolved without a choice. |
| 10 | Chain trace sites are placed relative to the previous site (ring + terrain + direction) and relocated silently when someone settles on them; public sites block settling instead. |
| 11 | Duplicate fragments convert to 25 water × tier. |
| 12 | System players never trigger site events and avoid public site cells when settling. |
| 13 | Content as TypeScript modules (not JSON) under `apps/server/src/content/` with the `#content/*` alias (created by 052, first in the build order); texts are served by the API, never bundled in the web. |
| 15 | **Build order**: after 048 and 052, before 050 and 051. Until 051 lands there is no site type, so no site spawns; `relic_dig` and `holdsRelic` go through stubs until 050. |
| 14 | Story quests start at chain start and mirror fragments (`story:has_fragment`); fragments still come from trace events, `StoryGrantPort` grants are an extra channel limited to the player's next step. |

## UI consistency (slice 067)

Expedition report and dialog: site and trail coordinates are links, event and outcome texts are linkified, found and left resources are `ResourceList`s.

## Fog and reconnaissance (slice 064)

Public sites are hidden on Inconnu cells (the « regardless of fog » rule is gone); an explore becomes an expedition only for a site visible to the sender on a known cell; scout-only survivors without a haul stay on the site in reconnaissance; a plain explore rolls a trouvaille only after mapping at least 3 new cells. See [`064`](../064-fog-and-reconnaissance/spec.md).

## Halte, redirection et interception (slice 068)

An expedition waiting for a decision can be neither halted nor redirected; an expedition halted on its way keeps its target, and « Reprendre » validates the site again. See [`068`](../068-halt-and-interception/spec.md).
