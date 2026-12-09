# Slice 076 — Embellies et ensemencement: favourable weather and fighting the storm

**Status**: Implemented on `main` (slice 076).

**Index**: Embellies et ensemencement: three favourable drifting weather events (Pluie fertile, Ciel dégagé, Vent porteur), the Coupole antiradiations building and the Météorologie technology whose Ensemencement opens a Trouée in a storm or mist

## Summary

**Why.** The two environmental world events, « Tempête radioactive » and « Brume » ([`053`](../053-world-events/spec.md), drifting since [`071`](../071-drifting-weather/spec.md)), only ever hurt. A storm cuts every production of the settlements it covers by 30 % and slows their movements by 25 %. A mist hides incoming attacks. The weather is something players endure: no event helps them, and nothing they own or do changes what a storm does to them. The owner asked for events « comme la brume et la tempête mais plus positifs pour les joueurs » and for « la possibilité de lutter contre des évènements (tempête en particulier) ».

**Evidence: what the weather weighs today.**
- A storm comes every 4 ± 1 days, for 12 h. It travels about 60 cells at 5 cells per game hour. Its region has a radius of 13–20 (mean outline radius 15–22 cells).
- A settlement on the centre line stays under it for about 6–9 game hours. That costs `0.3 × 6–9 h` ≈ 2–2.7 h of its full production, plus slower movements.
- A city inside the populated part of the map is on a storm's track about one storm in three, so roughly every two weeks.
- The storm is therefore a recurring nuisance rather than a threat. Counterplay has to be cheap to understand and occasional to use, and its cost has to be the same order as what it saves (§5.4).

**What changes.**

1. **Three favourable environmental events** (the « Embellies »), in the same family as the storm and the mist. Each is a drifting cloud with the 053 / 071 machinery: region, track, coverage, start report, radio lines, map layer.
   - « Pluie fertile » (`fertile_rain`): mushroom +40 % and water +20 %.
   - « Ciel dégagé » (`clear_sky`): plasma +40 % and solar energy +50 %.
   - « Vent porteur » (`tailwind`): movements −20 % of duration and plastic +25 %.
2. **Fair aim.** The scheduler aims an Embellie at the settlements of **active** Players and favours those that did not get one in the last 7 days. Anyone it passes over still benefits, inactive and System-controlled Players included.
3. **« Coupole antiradiations »**: a new city building (`radiation_dome`). It takes 4 points off the storm's production penalty per level, up to level 5 (−30 % → −10 %). Its levels count in the Building level cap (slice [`074`](../074-city-extension/spec.md)), so sheltering a city costs levels that would otherwise produce.
4. **« Météorologie »**: a new technology (`meteorology`, max level 3). It unlocks the **Ensemencement**: a one-off action, paid in resources, that opens a **Trouée** in a storm or a mist above one own or allied settlement. Inside the Trouée the cloud's effects are lifted until the cloud has passed, for at most 8 game hours. The cost scales with what is protected. Allies can seed above each other's settlements.
5. **Tracking.** A Counter `clearings_launched`, an Achievement « Perce-nuages », and the reach and leave radio lines for the new clouds.

**Depends on**:
- [`053`](../053-world-events/spec.md) (world events, environment effects, calendar, overlap rules, reports, chat announcements, admin);
- [`071`](../071-drifting-weather/spec.md) (drift, track, `coverWindow`, `sweptCells`, coverage tick, start report windows);
- [`006`](../006-city-lifecycle-gathering/spec.md) / [`026`](../026-plasma-economy/spec.md) / [`035`](../035-faction-exchange/spec.md) (production, energy ratio, plasma, water);
- [`007`](../007-buildings-upgrade-queue/spec.md) / [`008`](../008-technology-research/spec.md) / [`014`](../014-requirements-pricing/spec.md) (buildings, research, requirements, pricing);
- [`074`](../074-city-extension/spec.md) (Building level cap);
- [`033`](../033-alliances/spec.md) (allies);
- [`043`](../043-catalogue-card-grids/spec.md) / [`044`](../044-world-map-revamp/spec.md) / [`057`](../057-game-shell/spec.md) (catalogue cards, map, HUD badges, radio);
- [`052`](../052-quests-and-achievements/spec.md) (Counters, Achievements, Titles);
- [`064`](../064-fog-and-reconnaissance/spec.md) / [`065`](../065-territory/spec.md) / [`068`](../068-halt-and-interception/spec.md) / [`070`](../070-occupation/spec.md) (the mist readers a Trouée lifts).

## Decisions (locked)

| Topic | Decision |
| --- | --- |
| Family | The three Embellies are `kind = 'environment'` events like the storm and the mist. They have the same lifecycle, region, drift, overlap test, coverage tick, start report and map layer. A pure constant `WORLD_EVENT_POLARITY` gives each environmental code `harmful` (storm, mist) or `favourable` (the three new ones). Nothing about polarity is stored. |
| Effects | One main resource per Embellie, at +40 % (plastic: +25 %, because the wind also speeds movements). Production effects apply to cities and outposts alike, as the storm's do; outposts only produce plastic and mushroom. |
| Aim | Same heart and track planner as 071, with two changes: only settlements of active Players (action within 7 days) count, and settlements an Embellie swept in the last 7 days count for half (§2.2). |
| Frequency | Rain and clear sky every 5 ± 1 days, wind every 6 ± 1.5 days. That is about 37 h of Embellie a week against 35 h of storm and mist (§2.1). |
| Concurrency | At most 3 environmental events at once: at most 2 harmful and at most 2 favourable. At most 5 non-story events at once (was 4). |
| Stacking | Regions still never overlap (053 / 071 rule over every environmental code), so the scheduler never stacks two clouds. Admin events forced past the rule stack by multiplying (§3.4). |
| Coupole | A city building inside the Building level cap, max level 5, −4 points of storm production penalty per level. City only, production only. Needs Architecture 4 and Météorologie 1. |
| Météorologie | Technology, max level 3. Level 1: Ensemencement with a Trouée of radius 1. Level 2: radius 2. Level 3: Ensemencement cost × 0.75. |
| Ensemencement | Launched from an own city on an active or imminent storm or mist. Target: the launching city, or an own or allied city or permanent outpost within 10 cells. Cost: one game hour of the target's base production (half for a mist), paid from the launching city. At most one Trouée per target and event, and at most 3 Ensemencements per Player and event. |
| Trouée | Manhattan disc anchored on the target's Seat. It never moves and never deflects the cloud. It lifts all of that event's effects on its cells, from the launch until the cloud has left the target, for at most 8 game hours. It is public on the map. |
| Not free | The Coupole costs cap levels and never reaches immunity (−10 % at level 5). The Ensemencement costs resources at about half of what it saves at best (§6.4) and has a hard duration. |
| AI | System-controlled Players get every effect, good and bad. They never build the Coupole, never research Météorologie and never seed. |
| Existing data | Events in progress keep running. New codes are anchored at deploy, so their first occurrences come 1, 2 and 3 game days later rather than all at once. |

## Vocabulary (to add to `CONTEXT.md` on implementation)

| Term | Meaning | Avoid |
| --- | --- | --- |
| **Embellie** (favourable weather) | An environmental world event that helps the settlements it covers: « Pluie fertile », « Ciel dégagé », « Vent porteur ». It drifts like a storm. | buff, bonus event, good event, blessing |
| **Polarity** (FR « nature ») | Whether an environmental event is harmful (storm, mist) or an Embellie. A constant of the code, never stored. | type, kind (`kind` is the 053 family) |
| **Coupole antiradiations** (`radiation_dome`) | The city building that reduces a storm's production penalty in its city, 4 points per level, max level 5. Inside the Building level cap. | shield, dome (alone), shelter (the Abri souterrain protects stock from loot) |
| **Météorologie** (`meteorology`) | The technology that unlocks Ensemencement (max level 3). | weather tech, climatology |
| **Ensemencement** (seeding) | The one-off action of a city that opens a Trouée in a storm or a mist above one own or allied settlement, for a resource cost. | dispel, cast, blast, cloud-busting |
| **Trouée** (clearing) | The Manhattan disc of cells, anchored on a settlement's Seat, where a seeded storm's or mist's effects are lifted until the cloud has passed (at most 8 game hours). | hole, bubble, shelter, zone, break |

## 1. The Embellies

### 1.1 Effects

All multipliers are read at the instant of the effect, against the cloud's position at that instant (071 §3).

| Code | FR | Effect on cities | Effect on outposts | Effect on movements |
| --- | --- | --- | --- | --- |
| `fertile_rain` | « Pluie fertile » | Mushroom × **1.4**, water × **1.2** | Mushroom × 1.4 | — |
| `clear_sky` | « Ciel dégagé » | Plasma × **1.4**; the cell's solar coefficient × **1.5** when the solar energy is computed (§3.2) | — (outposts have neither plasma nor energy) | — |
| `tailwind` | « Vent porteur » | Plastic × **1.25** | Plastic × 1.25 | Movements created with origin **or** destination covered: duration × **0.8** (§3.3) |

- **Ciel dégagé, energy.** The extra solar energy only raises production when the city's supply falls short of its production buildings' needs (`production_energy_ratio` < 1, 026). A city whose supply already covers its needs gains nothing from it. Plasma +40 % is the part every city gets.
- **Vent porteur, movements.** The rule mirrors the storm's: the multiplier is fixed when the movement is created, from the cloud's position at that instant (071 « Movement slowdown »). It applies to every movement that goes through `getMovementDurationMultiplier`: sends, returns, Redirection legs (068), Interception candidates, outpost abandon, wreckage hauls, Guild jobs and the send wizard estimate. Horde movements keep their fixed `arrive_at` (053) and are never sped up.
- **Rewards ignore Embellies**, as they ignore the storm. The 052 and 053 rewards worth « N hours of production » use `cityEarningsPerSecond(input, { world_events: false })`, and so does the Ensemencement cost (§5.3).

### 1.2 Why these numbers

Per settlement and per passage, the duration under the cloud is about `chord / speed`, with a chord of about 30–45 cells:

| Event | Speed (cells / game h) | Duration | Time under it on the centre line | Gain or loss per passage |
| --- | --- | --- | --- | --- |
| Storm (today) | 5 | 12 h | 6–9 h | −30 % of all four resources: ≈ 2–2.7 h of full production |
| Pluie fertile | 4 | 10 h | 7.5–10 h | +40 % mushroom, +20 % water: ≈ 3–4 h of mushroom and 1.5–2 h of water |
| Ciel dégagé | 3 | 10 h | up to the whole 10 h | +40 % plasma: ≈ 4 h of plasma, more for an energy-starved city |
| Vent porteur | 8 | 8 h | 4–5.5 h | +25 % plastic: ≈ 1–1.4 h of plastic, plus every movement sent from or to it −20 % |

Each Embellie is worth about one storm passage, concentrated on one resource. It is favourable without being decisive.

## 2. Calendar and aim

### 2.1 Calendar

New rows in `WORLD_EVENT_CALENDAR` (real time before `GAME_TIME_SCALE`, which divides every interval, duration and lead, as for every world event):

| Code | Interval | Duration (min–max) | Announcement lead | First one |
| --- | --- | --- | --- | --- |
| `fertile_rain` | 5 d ± 1 d | 10 h (6–16 h) | 2 h | 1 d after its anchor (« Persistence and migration ») |
| `clear_sky` | 5 d ± 1 d | 10 h (6–16 h) | 2 h | 2 d after its anchor |
| `tailwind` | 6 d ± 1.5 d | 8 h (4–12 h) | 1 h | 3 d after its anchor |

Weekly exposure of the world:
- harmful weather: storm `12 h × 7/4` = 21 h, plus mist `8 h × 7/4` = 14 h, so 35 h;
- Embellies: rain `10 h × 7/5` = 14 h, clear sky 14 h, wind `8 h × 7/6` ≈ 9 h, so about 37 h.

Every 053 calendar rule applies unchanged:
- quiet hours at scale 1 (starts between 10:00 and 22:00 Europe/Paris);
- deterministic jitter;
- horde priority (no Embellie starts while a horde is announced or active);
- the paused scheduler.

### 2.2 Heart and track

`plan.ts` uses 071's planner (`chooseHeart`, `planTrack`) for the three new codes, with these differences:

| Step | Storm and mist (unchanged) | Embellie |
| --- | --- | --- |
| Settlements counted | Every human settlement | Settlements of **active** human Players only: `auth.last_action_at` within `ACTIVE_PLAYER_WINDOW_MS` (7 days, the caravan's rule). |
| Weight of a settlement | 1 | **0.5** when an Embellie swept it in the last 7 days (game time), else 1. |
| Heart rule | At least 3 settlements within the radius, else 053's fallback | Same rule on the weighted count (≥ 3), same fallback. |
| Track choice | Heading that sweeps the most settlements | Heading that sweeps the largest **weight**. |
| Speed | storm 5, mist 3 cells per game hour, ± 25 % | rain **4**, clear sky **3**, wind **8**, ± 25 % |

- **« Swept in the last 7 days »** is computed, not stored. The planner loads the Embellies `finished` with `ends_at` within 7 days (scaled), then runs `sweptCells` on each stored track. These are a handful of rows a week, and 071's functions are pure.
- **Water.** The heart is never a water cell (053 / 055). The cloud crosses water freely.

### 2.3 Concurrency and overlap

| Rule | Before | After |
| --- | --- | --- |
| Environmental events at once | ≤ 2 | ≤ 3, of which ≤ 2 harmful and ≤ 2 favourable |
| Non-story events at once | ≤ 4 | ≤ 5 |
| Regions | Never overlap while both are shown (071 `tracksOverlap`) | Unchanged, across every environmental code: a storm and a rain never overlap |

`limitOf` and `overlapProblem` (`plan.ts`) count by polarity on top of the family. Constants: `MAX_ACTIVE_ENVIRONMENT = 3`, `MAX_ACTIVE_HARMFUL = 2`, `MAX_ACTIVE_FAVOURABLE = 2`, `MAX_ACTIVE_NON_STORY = 5`.

## 3. Effects in the code

### 3.1 The modifier cache

`WorldEventModifierCache` (`app/service/world-event.ts`) keeps the active environmental events and, new, the active Trouées of each (§5). `covering(code, cell, at)` returns a region only when the cloud covers the cell at `at` **and** no Trouée of that event contains the cell at `at` (Manhattan distance to its centre ≤ its radius, `starts_at ≤ at < ends_at`). Every existing reader inherits the Trouée through this one test: production, movement duration, `isMisted`, espionage penalty, markers, sightings, passage detection, territory display, interception targeting, occupier names.

`WorldEventService` gains:

| Method | Returns | Readers |
| --- | --- | --- |
| `getProductionModifiers(coordinates, at)` | `{ storm: boolean, resource: Resource, solar: number, codes: WorldEventCode[] }`. `storm` is true when a storm covers the cell; `resource` is the product of the covering Embellies' resource multipliers (1 elsewhere); `solar` is the clear-sky factor (1 elsewhere); `codes` lists the covering events, for the breakdown lines. | `loadCityProductionInputs`, `loadOutpostProductionInputs` (`app/service/production.ts`) |
| `getMovementDurationMultiplier(origin, destination, at)` | `harmful × favourable`: harmful is storm 1.25, else mist 1.1, else 1 (053: the strongest applies); favourable is 0.8 when a wind covers the origin or the destination, else 1 | Every caller listed in §1.1 |
| `getMovementWorldEvent(origin, destination, at)` | `{ code, multiplier }[]`, the lines behind the multiplier above, for the wizard | `app/query/troop/movement/estimate.ts` |

`getProductionMultiplier` and `getProductionEvent` are removed (their two readers move to `getProductionModifiers`).

### 3.2 Production (pure core)

`CityProductionInput.storm_multiplier` and `OutpostProductionInput.storm_multiplier` become `world_event: WorldEventProductionModifiers` (the shape above, `codes` aside). The core applies it:

```
storm_multiplier(city)    = storm ? STORM_PRODUCTION_MULTIPLIER + RADIATION_DOME_STEP × dome_level : 1
                          = storm ? 0.70 + 0.04 × level : 1        (level 0–5 → 0.70 … 0.90)
storm_multiplier(outpost) = storm ? 0.70 : 1
owner_multiplier          = faction × relics × uniform(storm_multiplier) × resource      (per resource)
solar coefficient         = cell.solar_coefficient × solar                               (energy only)
```

- `cityEnergyBreakdown` multiplies the cell's solar coefficient by `solar` for `energy`. `pre_cell_energy` and `neutral_photovoltaic_energy` stay on a neutral cell, without the event.
- `cityEarningsPerSecond(input, { world_events: false })` neutralises all of it: storm, dome, Embellies and solar.
- `productionWorldEvent` becomes `productionWorldEvents(input, dome_level)`. It returns one line per covering event (see « HTTP and API client »).

### 3.3 Movements

`getMovementDurationMultiplier` keeps its signature, so the eight call sites (`speed.ts`, `create.ts`, `shared.ts`, `wreckage/battle.ts`, `guild/trigger.ts`, `outpost/abandon.ts`, `estimate.ts`, 068 legs) change nothing. A movement sent from a covered city during a wind and arriving in a storm gets `1.25 × 0.8 = 1.0`.

### 3.4 Stacking (admin `force` only)

The scheduler never overlaps two regions, so stacking only happens when an admin forces an event over another.

| Combination | Result |
| --- | --- |
| Two Embellies | Resource multipliers multiply per resource; solar factors multiply; the wind factor applies once. |
| Storm + Embellie | `storm_multiplier × resource` per resource. For example, storm and rain on a city with no Coupole: mushroom `0.7 × 1.4 = 0.98`. |
| Storm + mist | Unchanged (053): production from the storm; movement takes the strongest harmful factor (storm). |
| Trouée | Lifts only the seeded event; another cloud over the same cells still applies. |

## 4. « Coupole antiradiations » (`radiation_dome`)

### 4.1 Rules

| Item | Rule |
| --- | --- |
| Place | Cities only. A new `BuildingCode.RADIATION_DOME`; every city gets its row at level 0 (« Persistence and migration »). |
| Effect | While a storm covers the city, its production multiplier is `0.70 + 0.04 × level` instead of 0.70. Level 5 gives `0.90` (−10 %). No effect on movements, on outposts, on the mist or on Embellies. |
| Maximum | Level 5 (`BUILDING_MAX_LEVEL`). |
| Building level cap | **Inside** the cap (074): each level counts in `building_levels_used`. Five levels of a 150-level city are levels that do not produce. Not in `OUTSIDE_LEVEL_CAP_CODES`. |
| Requirements | Technology Architecture 4 and Météorologie 1 (`BuildingRequirement`). |
| Energy | None: it is neither a producer nor a consumer. |
| Cost (`building_costs`) | Plastic 6,000 × 2 per level, mushroom 6,000 × 2, plasma 600 × 2; duration 1,800 s of game time × 2 per level, reduced by Architecture like every building. |
| Value | Counts in the building value (034) and the Development (070) like any building. |
| Catalogue | Family « Production » (043), after the water purifier. `building_order`: after `TERRAFORMING_STATION`; the exact number is set at implementation, after any building slice 077 adds. |

| Level | Plastic | Mushroom | Plasma | Duration (game time, before Architecture) | Storm penalty in the city |
| --- | --- | --- | --- | --- | --- |
| 1 | 6,000 | 6,000 | 600 | 30 min | −26 % |
| 2 | 12,000 | 12,000 | 1,200 | 1 h | −22 % |
| 3 | 24,000 | 24,000 | 2,400 | 2 h | −18 % |
| 4 | 48,000 | 48,000 | 4,800 | 4 h | −14 % |
| 5 | 96,000 | 96,000 | 9,600 | 8 h | −10 % |

### 4.2 Copy

- Name « Coupole antiradiations ».
- Effect: « Réduit de 4 points par niveau la baisse de production due aux tempêtes radioactives dans la ville (−30 % → −10 % au niveau 5). Niveau maximum 5 ».
- Description: « Des arceaux de tubes soudés, tendus de bâches plombées et de plaques de toiture récupérées, enjambent les ateliers et les serres. Quand le ciel vire au jaune et que les compteurs se mettent à crépiter, on rabat les volets et l'on continue de travailler à la lueur des lampes. La coupole ne retient pas tout : la poussière finit toujours par passer sous les joints. Mais la ville ne s'arrête plus à chaque tempête. »

## 5. Ensemencement and Trouée

### 5.1 « Météorologie » (`meteorology`)

| Item | Rule |
| --- | --- |
| Code | New `TechnologyCode.METEOROLOGY`; every Player gets its row at level 0 (« Persistence and migration »). |
| Maximum | Level 3. Technologies have no maximum today outside guild exclusives (`GUILD_MAX_LEVEL`). A new `TECHNOLOGY_MAX_LEVEL` (guild maxima plus `meteorology: 3`) replaces `GUILD_MAX_LEVEL` in `start-research.ts` and `research.ts`. |
| Requirement | Research lab 4 (`TechnologyRequirement`). |
| Cost (`technology_costs`) | Plastic 8,000 × 2.5 per level, mushroom 8,000 × 2.5, plasma 1,000 × 2.5; duration 900 s of game time × 2.5 per level, reduced by the lab like every research. |
| Level 1 | Unlocks Ensemencement; Trouée radius **1** (5 cells). |
| Level 2 | Trouée radius **2** (13 cells). |
| Level 3 | Ensemencement cost × **0.75**. |

| Level | Plastic | Mushroom | Plasma | Duration (game time, before the lab) |
| --- | --- | --- | --- | --- |
| 1 | 8,000 | 8,000 | 1,000 | 15 min |
| 2 | 20,000 | 20,000 | 2,500 | 37 min 30 s |
| 3 | 50,000 | 50,000 | 6,250 | 1 h 34 min |

Copy:
- Name « Météorologie ».
- Effect: « Niveau 1 : débloque l'ensemencement des tempêtes et des brumes (trouée de rayon 1). Niveau 2 : trouée de rayon 2. Niveau 3 : coût de l'ensemencement −25 %. Niveau maximum 3 ».
- Description: « Sur le toit du laboratoire, une girouette tordue, un baromètre à aiguille et des ballons de sonde rapiécés. Les relevés s'empilent dans des cahiers d'écolier. Quelqu'un a retrouvé, dans les archives d'un aérodrome, comment charger des fusées de sels d'argent pour faire pleuvoir un nuage avant qu'il n'arrive. Ça ne marche pas toujours. Ça marche assez. »

### 5.2 Launching (`POST /world-event/:world_event_id/clearing`)

`app/command/world-event/clearing.ts`, one transaction locking the event row, then the launching city row:

| # | Check | Error |
| --- | --- | --- |
| 1 | The event is a `radioactive_storm` or a `mist`, announced or active, and not past `ends_at`. | `world-event:clearing-wrong-event` |
| 2 | The Player has Météorologie ≥ 1. | `world-event:clearing-locked` |
| 3 | The launching city is the Player's own and not under an Occupation (070). | `city:not-found` (not theirs), `world-event:clearing-city-occupied` |
| 4 | The target is the launching city, or a city or permanent outpost owned by the Player or by a member of their current Alliance (033). Temporary camps and Field posts are not targets. | `world-event:clearing-target-invalid` |
| 5 | Manhattan distance from the launching city to the target ≤ `CLEARING_RANGE` (**10**). | `world-event:clearing-out-of-range` |
| 6 | The cloud covers the target's Seat now, or will within `CLEARING_LEAD` (**1 game hour**): `coverWindow(region, starts_at, ends_at, seat)` exists, `window.to > now` and `window.from − now ≤ 1 h`. | `world-event:clearing-not-covered` |
| 7 | No Trouée of this event on this target yet. | `world-event:clearing-exists` |
| 8 | The Player has launched fewer than `CLEARING_MAX_PER_PLAYER` (**3**) Ensemencements on this event. | `world-event:clearing-limit` |
| 9 | The launching city's stock holds the cost (§5.3). | The building upgrade's existing not-enough-resources error |

On success:
1. Debit the stock.
2. Insert the `world_event_clearing` row:
   - `center` = the target's Seat;
   - `radius` = 1 or 2 (Météorologie);
   - `starts_at` = now;
   - `ends_at = min(window.to, now + CLEARING_MAX_DURATION, event.ends_at)`, with `CLEARING_MAX_DURATION` = **8 game hours**.
3. Upsert the Player's `world_event_participant` row. A first participation counts `world_events_participated` (053).
4. Count `clearings_launched` +1 (052).

After the commit:
- reload the modifier cache;
- emit `world-event:clearing`;
- push the radio lines and the ally report (« Web UI », radio and reports rows);
- for a mist covering cells of the Trouée, run 071's `revealIncomingAfterCommit` on the human settlements inside the Trouée, so their owners see the attacks the mist hid.

**Before the cloud arrives.** A Trouée launched up to an hour early waits. It protects from the moment the cloud reaches its cells, and its 8-hour maximum counts from the launch. Launching early secures the place; launching late wastes nothing but the hours already lost.

**Drift.** The Trouée is anchored on the Seat: it never moves and never changes the cloud's track, speed or shape. The cloud goes on drifting around it. Because `ends_at` is at most `window.to`, the Trouée closes when the cloud has passed the target. Settlements at the edge of the Trouée may be uncovered by the cloud a little earlier or later than the Seat; the Trouée does not follow them.

### 5.3 Cost

```
hourly_r(target)   = base production of resource r of the target per game hour
                     (world events ignored: cityEarningsPerSecond / outpostEarningsPerSecond with world_events: false,
                      × 3600 ÷ GAME_TIME_SCALE, as the 053 rewards)
factor             = (event is a mist ? 0.5 : 1) × (Météorologie ≥ 3 ? 0.75 : 1)
cost_r             = max(CLEARING_MIN_COST[r], ceil(CLEARING_COST_HOURS × factor × hourly_r(target)))   for r in plastic, mushroom, plasma
```

- `CLEARING_COST_HOURS` = **1**. `CLEARING_MIN_COST` = plastic **300**, mushroom **300**, plasma **30**.
- No water.
- The cost follows **what is protected**: seeding above a large ally's city costs what that city makes in an hour, whoever pays.
- The cost is shown before confirming. For an allied target this reveals roughly its hourly production, which allies already see through reinforcements, routes and the Alliance pages.
- **Cancelled events** (admin): every Trouée of the event is refunded in full to its launching city, in the cancel transaction. A finished event, early or not, refunds nothing.

### 5.4 Is it worth it? (balance check)

For a city with no Coupole under a storm, the best case is a Trouée for the full 8 game hours. It saves `0.3 × 8 h` = **2.4 h** of production of every resource and costs **1 h** of plastic, mushroom and plasma. A Trouée opened for the last 3 hours of a passage saves 0.9 h for the same cost: a loss.

With a Coupole at level 5, the storm only costs 10 %. The best case saves 0.8 h for 1 h: Ensemencement no longer pays for the production alone. It still pays for the movements (no +25 %), for Trouées above allies and for the mist. So the Coupole and the Ensemencement are two ways of dealing with the same storm, not a combination toward immunity.

### 5.5 Trouée effects

Inside a Trouée of event E, for its duration, E has no effect at all. Every other cloud still applies.

| E | Lifted on the Trouée's cells |
| --- | --- |
| Storm | Production × 0.7 (and the Coupole is then irrelevant); movement × 1.25 for movements created with origin or destination there. |
| Mist | Hidden incoming attacks and spies; spy tier −1; anonymised markers; hidden sightings (064); passage detection and territory display (065); targeting (068); occupier name (070). |

## 6. Coverage tick and reports

071 §4 runs for every drifting environmental event, the Embellies included:

| Change | Radio « MONDE » to the human owner |
| --- | --- |
| Storm reaches, Coupole level ≥ 1 | « La tempête radioactive atteint Ville (12, 40) : production −22 % (Coupole antiradiations). » (the city's effective penalty; 071's copy without a Coupole) |
| Storm reaches, inside a Trouée | « La tempête radioactive atteint Ville (12, 40), mais la trouée tient jusqu'à 16:40. » |
| Rain reaches / leaves | « La pluie fertile atteint Ville (12, 40) : champignons +40 %, eau pure +20 %. » / « La pluie fertile quitte Ville (12, 40). » (an outpost: « … : champignons +40 %. ») |
| Clear sky reaches / leaves | « Le ciel se dégage au-dessus de Ville (12, 40) : plasma +40 %, énergie solaire +50 %. » / « Les nuages se referment sur Ville (12, 40). » (outposts get no line: the event does nothing there) |
| Wind reaches / leaves | « Un vent porteur souffle sur Ville (12, 40) : déplacements −20 %, plastique +25 %. » / « Le vent porteur retombe sur Ville (12, 40). » |
| Trouée closes while the cloud still covers the target | « La trouée se referme : la tempête retombe sur Ville (12, 40). » / « … : la brume retombe sur Ville (12, 40). » |

- `WorldEventCoverageEventPayload` gains `production_multiplier?: number` (the effective storm multiplier of that settlement) and `clearing_until?: number`.
- The Trouée-closing line comes from the same tick. Clearings with `ends_at ≤ now`, `end_notified_at` null and their event still active are marked notified. When the cloud still covers the target, the line goes out.
- **Start report** (071): the same `world_event` report goes to each human Player with a settlement on an Embellie's track, with each window: « Une pluie fertile dérive vers l'est et passera sur vos emplacements : Ville (12, 40) de 14:20 à 23:05 ; Avant-poste (18, 44) de 16:10 à 01:30. » The copy for the other two:
  - « Une éclaircie dérive vers le sud et passera au-dessus de vos emplacements : … »;
  - « Un vent porteur souffle vers l'ouest et passera sur vos emplacements : … ».
  
  An Embellie's report reads « bonne nouvelle » in tone: the web renders it with the info style, not the warning one.

### Chat announcements (`core/world-event/announcement.ts`)

| Moment | `fertile_rain` | `clear_sky` | `tailwind` |
| --- | --- | --- | --- |
| Announced | « [Annonce] Des nuages de pluie claire se forment près de (42, 57) et dériveront vers l'est. » | « [Annonce] La couche de poussière s'amincit près de (42, 57) : une éclaircie dérivera vers le sud. » | « [Annonce] Un vent porteur se lève près de (42, 57) et soufflera vers l'ouest. » |
| Started | « Une pluie fertile tombe sur (42, 57) et dérive vers l'est. » | « Le ciel se dégage au-dessus de (42, 57) ; l'éclaircie dérive vers le sud. » | « Le vent porteur souffle sur (42, 57) vers l'ouest. » |
| Static (admin speed 0) | « … va tomber autour de (42, 57). » / « Une pluie fertile tombe sur (42, 57). » | « … au-dessus de (42, 57). » / « Le ciel se dégage au-dessus de (42, 57). » | « … autour de (42, 57). » / « Le vent porteur souffle sur (42, 57). » |

There is no chat message for an Ensemencement: it is local, and the map shows it.

## HTTP and API client

| Change | Shape |
| --- | --- |
| `WorldEventCode` | Gains `'fertile_rain' \| 'clear_sky' \| 'tailwind'` (`SCHEDULED_WORLD_EVENT_CODES`, `WORLD_EVENT_KIND_BY_CODE` = `environment`). |
| `WorldEventView.effects` | Gains `polarity: 'harmful' \| 'favourable'`, `resource_multipliers?: Partial<Resource>` (rain `{ mushroom: 1.4, water: 1.2 }`, clear sky `{ plasma: 1.4 }`, wind `{ plastic: 1.25 }`), `solar_multiplier?: number` (clear sky 1.5). The wind's `movement_duration_multiplier` is 0.8. |
| `WorldEventView.clearings` | `WorldEventClearingView[]` (storm and mist; `[]` otherwise): `{ id, center: Coordinates, radius, starts_at, ends_at, player_name, alliance_tag: string \| null, mine: boolean }`. Only clearings not yet ended. Public, like regions (064). |
| City and outpost production breakdown | `world_event: { code, multiplier } \| null` becomes `world_events: { code, multipliers: Partial<Resource>, solar_multiplier?: number, dome_level?: number }[]`. The storm line carries its effective multiplier on all four resources and the city's dome level. Server, API client and web change in the same push. |
| `GET /troop/movement/estimate` | Gains `world_events: { code, multiplier }[]` (the lines behind the duration factor). |
| `GET /world-event/:world_event_id/clearing-options?city_id=` | `{ radius, max_duration_ms, remaining: number, targets: ClearingTarget[] }`, where `ClearingTarget = { kind: 'city' \| 'outpost', id, name, coordinates, owner_name, relation: 'mine' \| 'ally', window: { from, to } \| null, ends_at: number \| null, cost: Partial<Resource>, available: boolean, reason: ClearingRefusal \| null }`. It lists the Player's and allies' cities and permanent outposts within range whose Seat the cloud covers at some point of the event, with the reason a target is not available now (`not-covered-yet`, `exists`, `limit`, `not-enough-resources`). `world-event:clearing-locked` without Météorologie. |
| `POST /world-event/:world_event_id/clearing` | Body `{ city_id: string, target: { kind: 'city' \| 'outpost', id: string } }` → `{ clearing: WorldEventClearingView, cost: Partial<Resource> }`. Errors of §5.2. Rate limited like other commands. |
| Admin | `POST /admin/world-event` accepts the three codes, with `region` (heart) and `drift` as for storms (071 §2.2). `AdminWorldEvent` gains `clearings` (launcher, target, cost, times). |

New errors (`core/world-event/error.ts`, French copy in `helpers/error-translations.ts`):

| Code | French copy |
| --- | --- |
| `world-event:clearing-wrong-event` | « Seules les tempêtes et les brumes peuvent être ensemencées. » |
| `world-event:clearing-locked` | « Recherchez Météorologie pour ensemencer les nuages. » |
| `world-event:clearing-city-occupied` | « Une ville occupée ne peut pas lancer d'ensemencement. » |
| `world-event:clearing-target-invalid` | « Choisissez une de vos villes, un de vos avant-postes permanents ou ceux d'un allié. » |
| `world-event:clearing-out-of-range` | « Hors de portée : 10 cases au plus depuis la ville de lancement. » |
| `world-event:clearing-not-covered` | « Le nuage n'atteindra pas cet emplacement dans l'heure. » |
| `world-event:clearing-exists` | « Une trouée est déjà ouverte au-dessus de cet emplacement. » |
| `world-event:clearing-limit` | « Limite atteinte : 3 ensemencements par événement. » |

### WebSocket

| `AppEvent` | WS `type` | Payload | Recipients |
| --- | --- | --- | --- |
| `WorldEventClearing` | `world-event:clearing` | `{ world_event_id, clearing_id, center, radius, ends_at }` | Every connected human Player. The web invalidates `GET /world-event` (map, cards). |
| `WorldEventClearingNotice` | `world-event:clearing-notice` | `{ world_event_id, code, change: 'opened' \| 'closed', target: { kind, id, name, coordinates }, by_player_name: string \| null, ends_at }` | The launcher (`opened`) and the target's owner when it is someone else (`opened`). The target's owner gets `closed` (§6). |
| `WorldEventCoverage` (071) | `world-event:coverage` | Gains `production_multiplier?`, `clearing_until?`; carries the Embellie codes | As 071. |

## Web UI

| Place | Change |
| --- | --- |
| Names and effect lines (`world-event/translations.ts`) | `WORLD_EVENT_NAMES` gains « Pluie fertile », « Ciel dégagé », « Vent porteur ». New `effectLines`: « Champignons des villes et avant-postes de la région +40 % », « Eau pure des villes de la région +20 % », « Plasma des villes de la région +40 % », « Énergie solaire des villes de la région +50 % », « Plastique des villes et avant-postes de la région +25 % », « Déplacements depuis ou vers la région −20 % de durée ». The storm line adds « (moins avec une Coupole antiradiations) ». |
| HUD badge and banner line (057) | Embellies in tone `info`: « Pluie fertile sur (42, 57) — encore 5 h 10 · vos emplacements sont touchés ». `bannerPriority`: harmful environment before favourable (3 then 3.5), both after story. |
| Events page card | Effects, direction and speed, windows on the viewer's settlements (071). Storm and mist cards gain:<br>• a « Trouées » list: « Ville (12, 40) · rayon 2 · jusqu'à 16:40 · par Joueur [TAG] », with `CoordinatesLink`;<br>• an « Ensemencer » button, shown when the viewer has Météorologie ≥ 1 and at least one listed target. It opens the seeding dialog. |
| Seeding dialog (`world-event/clearing-dialog.tsx`) | Title « Ensemencer la tempête » / « Ensemencer la brume ». Intro: « Des fusées chargées de sels d'argent percent le nuage au-dessus d'un emplacement. La trouée tient jusqu'à ce que le nuage s'éloigne, 8 h au plus. »<br>Fields:<br>• « Depuis » (own city, current city first);<br>• « Au-dessus de » (targets from `clearing-options`, with « vous » / ally name, window « de 14:20 à 19:05 », disabled ones with their reason);<br>• « Rayon » « 1 case » / « 2 cases »;<br>• « Fin prévue » « vers 16:40 » (`GameTime`);<br>• « Coût » (`ResourceList`).<br>Submit with `ConfirmButton` « Ensemencer ». Without Météorologie: `EmptyState` « Recherchez Météorologie pour ensemencer les nuages. » with a link to the technology. |
| City and outpost dashboard chips (071) | Storm: « Tempête −22 % · encore 2 h 10 », from the breakdown's effective multiplier. Inside a Trouée: « Trouée · jusqu'à 16:40 ». Embellies: « Pluie fertile · champignons +40 % · encore 2 h 10 », « Ciel dégagé · plasma +40 % · encore 4 h », « Vent porteur · déplacements −20 % · encore 1 h 30 ». Approaching: « Pluie fertile dans 1 h 20 ». A storm or mist chip (current or approaching) gains an « Ensemencer » link to the dialog, prefilled with this settlement, when it is a valid target. |
| Production breakdown (header resource panel, city page) | One line per `world_events` entry: « Tempête radioactive −22 % (Coupole antiradiations niv. 2) », « Pluie fertile : champignons +40 %, eau pure +20 % », « Ciel dégagé : plasma +40 % ». The energy panel shows « Ciel dégagé : énergie solaire +50 % ». |
| Send wizard summary (045) | A line per `estimate.world_events` entry: « Vent porteur : durée −20 % », « Tempête radioactive : durée +25 % », « Brume : durée +10 % ». |
| Map, events layer (`map/layers/events.tsx`) | Textures:<br>• rain: slanted short streaks `#7fb3e0` at 35 % with a border, sliding along the heading like the storm hatch;<br>• clear sky: a warm feathered fill `#f2d17a` at 18 % with a dotted border;<br>• wind: three wavy streamlines `#d8e8dc` at 40 % along the heading, sliding.<br>Trouées are cut out of their storm or mist (`destination-out` on the Manhattan disc of cells) and ringed with a dashed `#e8c547` line. The same frame budget, hidden-tab pause and reduced-motion stop as 071. |
| Map hover card, cell menu | Hover: the Embellie's name, effects and time left; on a Trouée cell « Trouée — ouverte par Joueur [TAG] · jusqu'à 16:40 ». Cell menu on an own or allied city or permanent outpost that a storm or mist covers (or will within 1 h): « Ensemencer » (opens the dialog). |
| Minimap, legend | Minimap outlines in each event's colour. Legend rows « Pluie fertile », « Ciel dégagé », « Vent porteur », « Trouée ». |
| Building catalogue (043) | « Coupole antiradiations » card in « Production », with its effect and its level 5 maximum. Picture `/buildings/radiation_dome.webp` (047); until the artwork exists, the card uses the catalogue's existing missing-picture fallback. |
| Technology catalogue | « Météorologie » card (max level 3). |
| Radio and WS listener (`world-event/ws-listener.ts`) | The §6 coverage copy. `world-event:clearing-notice` lines:<br>• launcher: « Ensemencement réussi : trouée au-dessus de Ville (12, 40) jusqu'à 16:40. »;<br>• ally target: « Joueur a ouvert une trouée au-dessus de Ville (12, 40) jusqu'à 16:40. »;<br>• closing: the §6 line.<br>Channel « MONDE », link to `/events`. |
| Reports (012) | `world-event-details.tsx`: Embellie start report in the info style; new metadata kind `clearing` (for the ally target): « Joueur a ensemencé la tempête radioactive au-dessus de Ville (12, 40) : trouée de rayon 2 de 14:20 à 16:40. » |
| Objectives (052) | Achievement « Perce-nuages » and its Title. |

Coordinates use `CoordinatesLink`, times `GameTime`, durations `formatDuration`, resources `ResourceList` (067). The guard tests (`consistency-guard`, `a11y-guard`, `a11y`, `palette-contrast`) stay green: map colours are canvas-only, and UI text uses the existing tokens.

## Constants

In `core/world-event/constant/rules.ts` unless noted:

| Constant | Value |
| --- | --- |
| `WORLD_EVENT_CALENDAR.fertile_rain` | interval 5 d, jitter 1 d, duration 10 h (6–16 h), lead 2 h, first 1 d |
| `WORLD_EVENT_CALENDAR.clear_sky` | interval 5 d, jitter 1 d, duration 10 h (6–16 h), lead 2 h, first 2 d |
| `WORLD_EVENT_CALENDAR.tailwind` | interval 6 d, jitter 1.5 d, duration 8 h (4–12 h), lead 1 h, first 3 d |
| `WORLD_EVENT_POLARITY` | storm, mist `harmful`; rain, clear sky, wind `favourable` |
| `DRIFT_SPEED_CELLS_PER_GAME_HOUR` | + `fertile_rain: 4`, `clear_sky: 3`, `tailwind: 8` |
| `FERTILE_RAIN_MULTIPLIERS` | `{ mushroom: 1.4, water: 1.2 }` |
| `CLEAR_SKY_MULTIPLIERS` | `{ plasma: 1.4 }`, `CLEAR_SKY_SOLAR_MULTIPLIER = 1.5` |
| `TAILWIND_MULTIPLIERS` | `{ plastic: 1.25 }`, `TAILWIND_MOVEMENT_MULTIPLIER = 0.8` |
| `FAVOURABLE_RECENT_WINDOW_MS` | 7 d (game time) |
| `FAVOURABLE_RECENT_WEIGHT` | 0.5 |
| `MAX_ACTIVE_ENVIRONMENT` / `MAX_ACTIVE_HARMFUL` / `MAX_ACTIVE_FAVOURABLE` | 3 / 2 / 2 |
| `MAX_ACTIVE_NON_STORY` | 5 (was 4) |
| `RADIATION_DOME_STEP` (`core/building/constant`) | 0.04 per level |
| `RADIATION_DOME_MAX_LEVEL` | 5 |
| `METEOROLOGY_MAX_LEVEL` (`core/technology/constant`) | 3 |
| `CLEARING_RADIUS_BY_LEVEL` | `[0, 1, 2, 2]` |
| `CLEARING_COST_DISCOUNT_LEVEL` / `CLEARING_COST_DISCOUNT` | 3 / 0.75 |
| `CLEARING_RANGE` | 10 cells (Manhattan) |
| `CLEARING_LEAD_MS` | 1 game hour |
| `CLEARING_MAX_DURATION_MS` | 8 game hours |
| `CLEARING_MAX_PER_PLAYER` | 3 per event |
| `CLEARING_COST_HOURS` | 1 (mist × 0.5) |
| `CLEARING_MIN_COST` | plastic 300, mushroom 300, plasma 30 |

Game-hour constants go through `scaleWorldEventMs` like every world event duration.

## AI and system players

| Area | Rule |
| --- | --- |
| Effects | Embellies, storms and Trouées apply to System-controlled settlements like any other (053 « System players »). A System-controlled settlement inside someone's Trouée is protected too. |
| Aim | System-controlled settlements never count in an Embellie's aim (only active humans do). They still count in the storm's aim, as today. |
| Coupole, Météorologie | No AI goal names them (058). The generator only upgrades buildings and researches technologies its goals name, so they stay at level 0. The level-sum readers of 074 count the Coupole like any building, which changes nothing at level 0. |
| Ensemencement | Never launched by the AI. A human cannot target a System-controlled settlement (it is never an ally). |
| Radio, reports | Humans only (071). |

## Objectives

| Item | Rule |
| --- | --- |
| Counter | `clearings_launched` (stored, `STORED_COUNTER_CODES`): +1 per Ensemencement, in its transaction. |
| Participation | The first Ensemencement on an event creates the `world_event_participant` row and counts `world_events_participated` once (053). Embellies create no participation. |
| Achievement | `rainmaker`, FR « Perce-nuages »: `clearings_launched` at 1 / 10 / 50 (bronze, silver, gold), public. The gold tier unlocks the Title « Perce-nuages ». |
| Tasks | None in this slice. |

## Persistence and migration

Migration **next free number** (`000NN_favourable_weather.ts`, numbered after the latest one at implementation; slice 077 may take one first).

| Table / column | Columns | Indexes |
| --- | --- | --- |
| `world_event_clearing` (new) | `id` uuid PK, `world_event_id` uuid FK `world_event` on delete cascade, `player_id` uuid FK `player` on delete cascade (launcher), `launch_city_id` uuid FK `city` on delete set null, `target_kind` text (`city` \| `outpost`), `target_id` uuid, `center_x` / `center_y` int, `radius` smallint, `starts_at` / `ends_at` timestamptz, `cost_json` jsonb (`{ plastic, mushroom, plasma }`), `end_notified_at` timestamptz null, `refunded_at` timestamptz null, `created_at` timestamptz default now() | unique `(world_event_id, target_kind, target_id)`; `(world_event_id, player_id)`; `(ends_at)` where `end_notified_at is null` |
| `world_event_settings.code_anchors_json` (new) | jsonb not null default `'{}'`: code → anchor in epoch ms. `up` sets `fertile_rain`, `clear_sky` and `tailwind` to `now()`. | — |
| `building` rows | `up` inserts `radiation_dome` at level 0 for every city without one (as `00045_city_extension`). | — |
| `technology` rows | `up` inserts `meteorology` at level 0 for every Player without one (as `00013_intelligence`). | — |

- **Anchors.** `planNextStart` takes `anchor_at = code_anchors[code] ?? settings.anchor_at`. Without per-code anchors, a new code with no previous row would be due at once, because the world's anchor is weeks old, and all three Embellies would start at the first tick. City creation and Player creation add the new rows like the other codes.
- **`down`:**
  - deletes the `radiation_dome` waiting rows in `building_upgrade_queue` and the `meteorology` waiting rows in the research queue;
  - deletes the `radiation_dome` and `meteorology` rows;
  - drops the column and the table;
  - cancels the scheduled, announced and active rows of the three new codes (`status = 'cancelled'`), so the older code never reads an unknown code.
  
  As in 074, `down` is a rollback for before anyone builds or researches them.
- **No data step.** The migration needs no app code.
- **Test up, down, up** on a scratch copy of the local database (CLAUDE.md).

### At deploy

| What | Behaviour |
| --- | --- |
| Storms and mists announced or active | Keep running as they are. Every Coupole is at level 0 and no Trouée exists, so nothing changes until a Player builds or seeds. |
| Scheduled storms and mists | Unchanged; their concurrency is checked against the new limits at the next tick (the limits only rise). |
| New codes | Planned from their anchor: the first rain at deploy + 1 game day, clear sky + 2, wind + 3, each jittered, pushed by quiet hours, hordes and the overlap rule. |
| Production breakdown wire change | Server and web ship together; a stale web tab reads `world_events` as absent and shows no line until reloaded. |
| Rewards | Unchanged: they ignore world events. |

## Testing

| Area | Cases |
| --- | --- |
| Core production | Rain, clear sky and wind multipliers per resource for a city and an outpost. Clear sky solar raises energy and the production ratio only when supply is short. Storm with Coupole levels 0–5 (0.70 … 0.90). Coupole has no effect outside a storm or on an outpost. Stacking (forced overlap) multiplies. `world_events: false` neutralises everything. Breakdown lines per event with dome level. |
| Movement multiplier | Wind × 0.8 on origin or destination covered at creation. Storm and wind give 1.0. Trouée lifts the storm's × 1.25 on its cells only. Hordes keep their fixed arrival. Estimate lines. |
| Calendar and aim | New calendar rows. Per-code anchors (first rain one game day after the anchor, not at once). Only active Players' settlements count. The recent-sweep weight of 0.5 changes the chosen heading. Polarity concurrency: 2 harmful + 1 favourable allowed, a third harmful refused, a third favourable refused, 3 environmental at most. Regions never overlap across polarities. Horde priority. `gameTimeScale` divides durations, leads and the 7-day window. |
| Coverage tick | Reach and leave lines for each Embellie (outposts get no clear-sky line). Storm reach line with the effective Coupole penalty and with an open Trouée. Trouée-closing line once, only while the cloud still covers the target. |
| Ensemencement | Each refusal of §5.2 (wrong event, locked, occupied city, invalid target incl. temporary camp and non-ally, out of range, not covered within 1 h, exists, limit, resources). Cost from the target's base production, the mist half, the level 3 discount and the minima. Radius by level. `ends_at = min(window.to, +8 h, event end)`. Early launch protects from arrival. Stock debited in the transaction. Participant row and `world_events_participated` once. `clearings_launched`. Cache reload. Mist Trouée reveals the hidden incoming attacks (`movement:incoming`) and re-hides them when it closes under the mist. Spy tier, markers, sightings, passage, territory and targeting inside a mist Trouée. Ally target gets the notice and the report. Cancel refunds in full; finish refunds nothing. |
| Building and technology | Coupole requirements, costs, max level 5, counted in `building_levels_used`, refused in a full city. Météorologie max level 3 via `TECHNOLOGY_MAX_LEVEL` (guild maxima unchanged). Migration rows. |
| Migration | Up, down, up on a scratch database: table, column, anchors, rows; `down` cancels pending rows of the new codes. |
| Admin | Create each new code with heart, heading and speed. Clearings listed. Cancel refunds. |
| AI | Snapshot and generator ignore the Coupole and Météorologie. System settlements get the effects. |
| Web | Names, effect lines, badge tone and priority. Event card Trouées list and « Ensemencer ». Dialog: targets, reasons, cost, locked state. Dashboard chips (Embellies, Coupole penalty, Trouée, « Ensemencer » link). Breakdown lines. Wizard duration lines. Map textures and Trouée cut-out (scene functions). Reduced motion. Legend and minimap rows. Radio copy. Report details. Catalogue cards. Guard tests. |

## Out of scope

- Steering, deflecting, stopping or dissolving a whole cloud; Trouées that move with the cloud.
- Attracting or creating an Embellie (seeding favourable weather), and Player- or Alliance-triggered events.
- Counterplay against hordes (053 has its own) and against Embellies' side effects (a wind speeding an enemy's attack).
- A salvage or flood event revealing wreckage: the « Convoi écrasé » already plays that role.
- Coupoles for outposts; Coupole effects on movements or on the mist.
- Tasks about the weather; Alliance-wide Ensemencement pools.
- The AI using any of this.

## Updates to other specs

| Spec | Change |
| --- | --- |
| [`053`](../053-world-events/spec.md) | Codes and calendar rows of the Embellies; polarity; concurrency 3 / 2 / 2 and non-story 5; per-code anchors; effects table rows; Trouées in `covering`; `WorldEventView.effects` and `clearings`; announcements; errors; admin; a « (slice 076) » section pointing here. |
| [`071`](../071-drifting-weather/spec.md) | Drift speeds of the new codes; the Embellie aim (active Players, recent-sweep weight); coverage lines for Embellies, the Coupole penalty and the Trouée; a « (slice 076) » section. |
| [`006`](../006-city-lifecycle-gathering/spec.md) / [`074`](../074-city-extension/spec.md) | The Coupole counts in the Building level cap. |
| [`007`](../007-buildings-upgrade-queue/spec.md) / [`014`](../014-requirements-pricing/spec.md) | `radiation_dome` building: costs, requirements, max level 5. |
| [`008`](../008-technology-research/spec.md) / [`014`](../014-requirements-pricing/spec.md) | `meteorology` technology: costs, requirement, max level 3, `TECHNOLOGY_MAX_LEVEL`. |
| [`026`](../026-plasma-economy/spec.md) | Clear-sky solar factor on the cell's solar coefficient for energy. |
| [`043`](../043-catalogue-card-grids/spec.md) / [`047`](../047-original-artwork/spec.md) | New building and technology cards; Coupole artwork to commission. |
| [`044`](../044-world-map-revamp/spec.md) | Embellie textures, Trouée cut-out, legend and minimap rows, cell menu « Ensemencer ». |
| [`045`](../045-movements-revamp/spec.md) | Wizard summary lines of the world event duration factors. |
| [`052`](../052-quests-and-achievements/spec.md) | Counter `clearings_launched`, Achievement `rainmaker` « Perce-nuages » and its Title. |
| [`058`](../058-smarter-ai-players/spec.md) | The AI ignores the Coupole, Météorologie and Ensemencement. |
| [`064`](../064-fog-and-reconnaissance/spec.md) / [`065`](../065-territory/spec.md) / [`068`](../068-halt-and-interception/spec.md) / [`070`](../070-occupation/spec.md) | A mist's effects are lifted inside its Trouées (through `isMisted`). |
| `CONTEXT.md` | Vocabulary above; « Region » now also covers the Embellies; « Drift » applies to every environmental event. |

## Files (expected)

- **Server core:**
  - `core/world-event/constant/{code,rules}.ts` (codes, polarity, calendar, multipliers, clearing constants);
  - `core/world-event/clearing.ts` (eligibility, cost, `ends_at`; pure, with its spec);
  - `core/world-event/announcement.ts`;
  - `core/world-event/view.ts`, `core/world-event/error.ts`;
  - `core/production/{city,outpost,multipliers}.ts`;
  - `core/building/constant/{code,order,max-level}.ts`, `core/pricing/constant/{building,technology}.ts`, `core/requirement/constant/{building,technology}.ts`;
  - `core/technology/constant/{code,max-level}.ts`;
  - `core/objective/counter.ts`, `core/objective/constant/achievement.ts`.
- **Server app:**
  - `app/service/world-event.ts` (cache with Trouées, `getProductionModifiers`, movement lines);
  - `app/service/production.ts`;
  - `app/command/world-event/{plan,environment,lifecycle,admin,clearing}.ts`;
  - `app/query/world-event/{view,clearing-options,admin}.ts`;
  - `app/query/troop/movement/estimate.ts`;
  - `app/command/technology/{start-research,research}.ts`;
  - the world-event repository port.
- **Adapters and web layer:**
  - migration `000NN_favourable_weather.ts`;
  - `adapter/database/types.ts`;
  - the world-event repository;
  - `web/handler/world-event/index.ts`, `web/router.ts`, `web/ws.ts`.
- **API client:** `endpoints/world-event/*`, `endpoints/city/get.ts`, `endpoints/troop/movement/estimate.ts`, `events.ts`.
- **Web:**
  - `modules/world-event/{translations,ws-listener,page,clearing-dialog,hooks,drift}.ts(x)`;
  - `modules/map/{layers/events,minimap,legend,cell-menu,page}.tsx`;
  - `modules/building/{translations,family}.ts`, the technology translations;
  - the dashboard production cards, `ui/header/resources/panel.tsx`, the production breakdown table;
  - `modules/movement/send/step-summary.tsx`;
  - `modules/communication/report/world-event-details.tsx`;
  - `helpers/error-translations.ts`, the objective translations.

## Numbers confirmed on review

1. **Three Embellies** and their effects: rain mushroom +40 % and water +20 %; clear sky plasma +40 % and solar energy +50 %; wind plastic +25 % and movements −20 %. Is a fourth, plastic-only event (a flood or salvage one) wanted instead of the wind's plastic?
2. **Frequency**: rain and clear sky every 5 ± 1 days (10 h), wind every 6 ± 1.5 days (8 h). That is about as many Embellie hours as storm and mist hours.
3. **Speeds**: rain 4, clear sky 3, wind 8 cells per game hour.
4. **Aim**: only active Players' settlements (7 days) count, and a settlement swept in the last 7 days counts for half. Storms keep aiming at every human settlement.
5. **Concurrency**: 3 environmental events at once (2 harmful, 2 favourable), 5 non-story events.
6. **Embellies never overlap** a storm or a mist (053 rule kept), so a rain cannot soften a storm.
7. **Coupole antiradiations** inside the Building level cap, max level 5, −4 points per level (−10 % at most), costs 6,000 / 6,000 / 600 × 2 per level and 30 min × 2. Requires Architecture 4 and Météorologie 1. The alternative is outside the cap with a higher resource cost.
8. **Météorologie** max level 3 (radius 1, radius 2, cost −25 %), costs 8,000 / 8,000 / 1,000 × 2.5, 15 min × 2.5, requires research lab 4.
9. **Ensemencement cost**: one game hour of the target's base plastic, mushroom and plasma (half for a mist), minimum 300 / 300 / 30, paid by the launching city. No water.
10. **Trouée duration**: until the cloud leaves the target, at most 8 game hours; launch allowed up to 1 game hour before the cloud arrives.
11. **Limits**: range 10 cells, one Trouée per target and event, 3 Ensemencements per Player and event.
12. **Allies** can seed above each other's settlements, which shows the target's approximate hourly production in the cost.
13. **The mist can be seeded too** (half price), lifting all of its effects in the Trouée, the hidden attacks included.
14. **Refund** in full only when an admin cancels the event.
15. **Achievement** « Perce-nuages » at 1 / 10 / 50 Ensemencements, with its Title.

## Implementation notes

**Built.**
- **Core.**
  - `WorldEventCode` gains `fertile_rain`, `clear_sky` and `tailwind` (`kind = 'environment'`, scheduled).
  - `core/world-event/constant/rules.ts` holds:
    - `WORLD_EVENT_POLARITY` and `polarityOf`;
    - the calendar rows with `first_after_anchor_ms` (1, 2 and 3 game days);
    - the drift speeds (4, 3 and 8 cells per game hour);
    - the Embellie multipliers;
    - concurrency `MAX_ACTIVE_ENVIRONMENT` 3, `MAX_ACTIVE_HARMFUL` 2, `MAX_ACTIVE_FAVOURABLE` 2, `MAX_ACTIVE_NON_STORY` 5;
    - the aim weight (`FAVOURABLE_RECENT_WEIGHT` 0.5 over `FAVOURABLE_RECENT_WINDOW_MS`);
    - the clearing constants (radius by level, cost hours, mist factor, level-3 discount, minima, 1 h lead, 8 h maximum, 10-cell range, 3 per Player and event).
  - `core/world-event/clearing.ts` (pure, with its spec): `clearingRadius`, `clearingCost`, `isCoveredSoon`, `clearingEndsAt`.
  - Production:
    - `WorldEventProductionModifiers` is `{ storm, resource, solar, codes }`;
    - `stormProductionMultiplier(storm, dome_level)` = `0.70 + 0.04 × level` (`core/building/constant/radiation-dome.ts`);
    - the breakdown's `world_event` becomes `world_events: ProductionWorldEventLine[]` (city and outpost);
    - the clear sky's solar factor multiplies the cell's solar coefficient for energy only.
  - `BuildingCode.RADIATION_DOME`:
    - cost 6 000 / 6 000 / 600 ×2 per level, 30 min ×2;
    - Architecture 4 and Météorologie 1;
    - max level 5, inside the building level cap.
  - `TechnologyCode.METEOROLOGY`:
    - cost 8 000 / 8 000 / 1 000 ×2.5 per level, 15 min ×2.5;
    - Laboratoire de recherche 4;
    - max level 3.
  - `core/technology/constant/max-level.ts`: `TECHNOLOGY_MAX_LEVEL`, which joins the guild maxima and Météorologie and is re-exported by the API client.
  - Objectives: stored counter `clearings_launched`; Achievement `rainmaker` « Perce-nuages » at 1 / 10 / 50, public, with the gold Title.
- **Server.**
  - **Planning.** `plan.ts` aims the Embellies with 071's planner:
    - only active Players' settlements count (`listActiveHumanIds`, action within 7 days);
    - a settlement an Embellie swept within the scaled 7-day window weighs 0.5 (`listFinishedSince`).
  - **Scheduler.** It reads per-code anchors from `world_event_settings.code_anchors_json` and applies the polarity concurrency at creation.
  - **Coverage tick.** `environment.ts` writes the Embellie reach and leave lines; outposts get no clear-sky line. The storm reach line carries the effective Coupole multiplier and `clearing_until` inside a Trouée.
  - **Ensemencement.**
    - `app/command/world-event/clearing.ts` checks §5.2 in order, prices the Ensemencement, debits the launching city and inserts the row. It also records participation, the counter and the Achievement.
    - It sends `WorldEventClearing` to every human Player, and `WorldEventClearingNotice` plus a `world_event` report of kind `clearing` to an allied target.
    - A mist Trouée re-sends `movement:incoming` to the target owner.
    - `closeEndedClearings` sends the closing notice once (`end_notified_at`). Cancelling an event refunds its Trouées (`refunded_at`); finishing refunds nothing.
  - **Reads.** `app/query/world-event/clearing-options.ts` and `clearing-targets.ts` list the targets with their window, end, cost and reason.
  - **Cache.** `WorldEventModifierCache.covering()` leaves out a cell inside an open Trouée, so production, movements and `isMisted` all honour it. The reload filters refunded rows.
  - **Movements.** `getMovementWorldEvent` returns the multiplier and its lines: wind × 0.8, storm × 1.25, mist × 1.1, products when several apply. `GET /troop/movement/estimate` returns `world_events`.
  - **Views.** `GET /world-event` gains `effects.polarity`, the resource and solar multipliers and the open `clearings`. `AdminWorldEvent` gains `clearings`.
- **Web.**
  - Names, effect lines (with « (moins avec une Coupole antiradiations) » on the storm), the HUD badge and banner in the info tone, banner priority after the harmful clouds.
  - Events page: the « Trouées » list and the « Ensemencer » button (Météorologie ≥ 1 and a listed target). The seeding dialog (`clearing-dialog.tsx`) opens from `/events?seed=<id>&target_kind=&target_id=` (`seed-search.ts`); without Météorologie it shows an `EmptyState` linking to the technology.
  - Dashboard chips:
    - the storm reads its multiplier from the breakdown line (« Tempête −22 % · encore … »);
    - « Trouée · jusqu'à 16:40 »;
    - the Embellie chips in the terminal tone;
    - an « Ensemencer » link on a storm or mist chip (current, or within the hour).
  - Production breakdown lines (storm in danger, Embellies in terminal), energy panel line of the clear sky, wizard summary « Événements » line.
  - Map:
    - rain streaks, clear-sky veil with a dotted border, wind streamlines;
    - Trouées cut out of their cloud and ringed in dashed `#e8c547`;
    - hover lines for Embellies and Trouées;
    - cell menu « Ensemencer »;
    - minimap outlines in each event's colour;
    - four legend rows.
  - Radio lines for every Embellie, the Coupole and the Trouée, and the Ensemencement notices. Reports: Embellie intros and the `clearing` report. The 8 error messages. Admin: the three codes in the create form and the Trouées of each event.
  - Catalogue copy, the « Production » family for the Coupole and the « Économie » branch for Météorologie. Research and upgrade panels stop at the maximum level.
- **Migration `00047_favourable_weather`** (slice 077 ships first with `00046_troop_upkeep`). Up, down, up on a throwaway `postgres:16` container. The base was migrated to `00045` plus 077's `00046_troop_upkeep` copied from `main`, with 2 000 players, 2 000 cities, an active storm, a scheduled mist, then after up an announced rain, a finished clear sky, a Trouée, a `clearing` report, 5 Coupole and 5 Météorologie waiting rows, 3 Coupoles at level 2 and a counter row.
  - Wall time through the migrate CLI: up 746 ms, down 735 ms, up again 738 ms, against 652 ms for a no-op run. The SQL itself takes about 0.1 s.
  - `down` removed every new row, the column and the table, cancelled the announced rain, kept the finished clear sky, and left 077's tables untouched.

**Deviations.**
- The Météorologie maximum answers `guild:max-level` (the existing `GuildError.MAX_LEVEL`, now driven by `TECHNOLOGY_MAX_LEVEL`) rather than a new error.
- No explicit city row lock in the Ensemencement: the event row lock (`for update`) serializes Ensemencements on one event, and the stock debit is in the same transaction.
- Embellies also get a finish chat line, like the storm and the mist.
- `GET /outpost/:id` exposes `world_events` too (the breakdown panel reads it).
- `WorldEventProductionModifiers` keeps a `codes` list for the breakdown lines.
- The 7-day active-Player window is not scaled by `gameTimeScale`; the recent-sweep window is.
- `down` also deletes `clearings_launched` counters, `rainmaker` Achievements and `clearing` reports (the older code cannot read them).
- The seeding dialog is a route (`/events?seed=`), so the dashboard chip, the cell menu and the event card share one link.
- Météorologie sits in the « Économie » branch of the technology catalogue.
- The mist Trouée radio copy (« … mais la trouée tient jusqu'à … », « La trouée se referme : la brume retombe sur … ») follows the storm's.
- The map cut-out is an even-odd clip of the stage minus the Trouée discs, not `destination-out`: the result is the same, but it erases only that cloud and nothing drawn under it.
- The cell menu offers « Ensemencer » on any own or allied settlement under a storm or mist (now or within the hour) when the viewer has Météorologie. The dialog and the server refuse a temporary camp.
- The `clearing` report reads its window from just before the launch, so it says « de 14:20 à 16:40 » and not « de à l'instant à … ».
- Reports follow slice 075's layout (merged after 076 was built): `worldEventView` gives the Embellie notices the success tone and drifting headlines (« Une pluie fertile passera sur 2 de vos emplacements », « Une éclaircie passera au-dessus de … »), and the `clearing` kind the headline « Ensemencement : une trouée s'ouvre sur Ville jusqu'à 16:40 » with five Key facts (Ensemencé par, Emplacement, Nuage, Rayon, Fenêtre). The rows are in 075 §3.5. No list outcome: 075 gives one to battles and spies only.
- Artwork: `buildings/radiation_dome` and `technologies/meteorology` are placeholders derived from the research lab and photovoltaic optimisation pictures (as 074 did); their briefs are in `scripts/art/manifest.mts`.
- No AI change was needed: the AI goal lists name their buildings and technologies explicitly, and its snapshot ignores the new codes. System settlements get the weather effects.

<!-- specs-index:later-slices:start -->
## Later slices

_Generated by `yarn specs:index` from the « Updates to other specs » table of each slice below: do not edit._

- [075 — Reports: unread first and readable details](../075-reports-readability/spec.md): If it adds or changes `world_event` report variants, each gets a headline, tone and key facts row in 075 §3.5's format.
<!-- specs-index:later-slices:end -->
