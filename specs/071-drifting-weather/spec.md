# Slice 071 — Nuages mobiles: drifting storms and mists

**Status**: Implemented on `main` (slice 071). See [Implementation notes](#implementation-notes).

**Index**: Nuages mobiles: storms and mists drift along a track, with their effects following the cloud

## Summary

Today a « Tempête radioactive » or a « Brume » ([`053`](../053-world-events/spec.md)) is a patch of the map that stays in place from start to end. The organic outline (053, « Region outline ») made it look like a cloud. The owner wants it to **behave** like one: it should move.

This slice makes both environmental events **drift**:

1. **A track.** At planning time each storm or mist gets a heading and a speed. Its centre slides along a straight line, with a gentle side-to-side sway. Its outline slowly changes shape as it travels.
2. **Effects follow the cloud.** Every effect stays as it is in 053, but it applies to the cells the cloud covers *at that moment*:
   - production drops while the storm is over a settlement;
   - an incoming attack stays hidden while the mist covers its target;
   - markers inside the mist are anonymised.
   
   A settlement is touched for part of the event, and more settlements are touched over the whole event.
3. **Players see it coming.**
   - **Map:** the map draws the cloud at its current position and its planned track. While it is announced, the cloud sits at its starting point with the track ahead.
   - **Start report:** at the start, players whose settlements lie on the track get the expected time window for each one.
   - **Radio:** a line goes out when the cloud reaches or leaves one of their settlements.
4. **Nothing stored per cell.** The position at any instant is a pure function of the stored start centre, radius, heading, speed and start time. The server and the web compute the same cloud from the same numbers, as the outline already does.

**Depends on**:
- [`053`](../053-world-events/spec.md) (world events, environment effects, region outline);
- [`044`](../044-world-map-revamp/spec.md) (map, minimap, hover card);
- [`064`](../064-fog-and-reconnaissance/spec.md) (sightings);
- [`065`](../065-territory/spec.md) (passage detection, territory display);
- [`068`](../068-halt-and-interception/spec.md) (targeting and ambushes);
- [`070`](../070-occupation/spec.md) (occupier name in the mist).

## Decisions (locked)

| Topic | Decision |
| --- | --- |
| Motion | Straight track from a start centre, at a constant speed, plus a sideways sway. No turning and no stopping. |
| Speeds | Storm **5** cells per game hour, mist **3** cells per game hour, each varied by a seeded ± 25 %. A 12 h storm travels about 60 cells; an 8 h mist about 24. |
| Heading | The scheduler picks the heading that sweeps the most human settlements (§2). The admin may impose one. |
| Shape | Same organic outline as 053, seeded once by the stored start centre and radius. It is translated along the track, and its lobes turn slowly with the distance travelled (§1.3). |
| Size | Unchanged (053 radii). No growth or shrinking. |
| Announced phase | The cloud is shown at its start position, static, with the full track. It starts moving at `starts_at`. |
| Effects | 053's effects and numbers, evaluated against the cloud's position at the instant each one is read (§3). |
| Movement slowdown | Unchanged rule: fixed at creation when the origin or destination is covered *at creation*. Crossing the cloud mid-route does not slow a movement. |
| Notifications | Start report with time windows for the settlements on the track. Radio line to the owner when the cloud reaches or leaves one of their settlements. |
| Running events | Events already announced or active when this ships keep a fixed position until they end. Scheduled ones get a track at the next tick. |
| Storage | No migration: the track lives in `world_event.params_json.drift`; `region_x` / `region_y` become the start centre for drifting events. |

## Vocabulary (in `CONTEXT.md`)

| Term | Meaning | Avoid |
| --- | --- | --- |
| **Dérive** (drift) | The motion of a storm or mist: heading, speed, sway. | « déplacement » (used for troop movements) |
| **Trajectoire** (track) | The line the cloud's centre follows from its start centre to where it will be at `ends_at`. | « chemin » (used for movement paths) |
| **Centre de départ** (start centre) | The stored region centre of a drifting event: where it sits while announced and where it starts moving. | — |
| **Cœur** (heart) | The point the scheduler wants the cloud to pass over at mid-event: the old region centre, chosen by 053's settlement rule. Not stored. | — |

## 1. Motion

### 1.1 Position

For a drifting region with stored start centre `S`, radius `r`, heading `h` and real speed `v`, at time `t`:

- **Distance travelled**: `d(t) = v × (clamp(t, starts_at, ∞) − starts_at)`, so `d = 0` before the start.
  - `v` is the speed per game hour divided by `scaleGameDurationMs(1 h)`, so it is in cells per real millisecond.
  - After `ends_at` the event is finished and has no position.
- **Direction**:
  - `u = (sin h, cos h)` is the heading as a compass bearing: 0° = north (y grows), 90° = east (x grows).
  - `n = (cos h, −sin h)` is its right-hand normal.
- **Sway**: `s(d) = A × sin(2π × d / λ)`, with `A = 0.25 × r` and `λ = 3 × r`. It is zero at the start and depends on the distance, not the time, so the web needs no game-time scale.
- **Centre**: `C(t) = S + u × d(t) + n × s(d(t))`. The centre is fractional and may leave the world: cells are clipped to the world as today.

A region without `drift`, or with speed 0, is static at `S`: today's behaviour.

### 1.2 Shared core

The functions live in a new `core/world-event/drift.ts`. It is pure and shared with the web through `@server-core`, so it imports its neighbours with relative paths.

| Function | Returns |
| --- | --- |
| `driftCenter(region, starts_at, at)` | `C(t)` (fractional). |
| `regionAt(region, starts_at, at)` | The region as it stands at `at`: its centre, its radius, its outline seed (always the stored `S` and `r`) and its lobe turn (§1.3). |
| `trackOf(region, starts_at, ends_at, steps)` | Points of the centre's path, for drawing. |
| `coverWindow(region, starts_at, ends_at, cell)` | `{ from, to }` when the cell is covered at some point of the event, else `null`. It samples every 0.25 cell of travel, so it is exact to a few game minutes. |
| `sweptCells(region, starts_at, ends_at, cells)` | The subset of the given cells covered at some point of the event. |

`regionShapeContains` and `regionOutline` (`region-shape.ts`) accept that shaped region. The outline's seed stays `region:Sx:Sy:r`, so the shape is the same cloud from start to end, translated and slowly turning.

### 1.3 Shape over time

Each harmonic `k` of 053's outline turns its phase with the distance travelled: `φ_k(d) = φ_k + w_k × d / r`.
- `w_k` is seeded from the outline seed, in `[−0.5, 0.5]`.
- After one radius of travel a lobe has moved by at most half a radian. A full storm track of about 4 radii reshapes the cloud visibly without making it flicker.

## 2. Planning the track

### 2.1 Scheduler

`plan.ts`, for `radioactive_storm` and `mist`:

1. **Heart.** The scheduler picks it with 053's rule (`pickRegionCenter`): at least 3 human settlements within the radius, or the fallback. The heart is not stored.
2. **Speed.** The per-code speed × a seeded factor in `[0.75, 1.25]`. Track length `L = speed × duration in game hours`.
3. **Candidate headings.** Eight headings 45° apart, from a seeded offset in `[0°, 45°)`. For each, the track is centred on the heart: `S = heart − u × L / 2`.
4. **Fit.** Keep a candidate when:
   - the centre stays inside the world (`1 … WORLD_SIZE`) at `S` and at `S + u × L`;
   - it does not overlap a taken region (§2.3).
   
   When no candidate fits, try again with `L / 2`, then `L / 4`. When none fits even then, fall back to 053's conflict handling: push the start after the blocking event.
5. **Choice.** Among the candidates that fit, pick the one whose track sweeps the most human settlements (`sweptCells`, ignoring sway). Ties go to the first candidate in seeded order.
6. **Store.**
   - `region_x` / `region_y` = `S`, rounded;
   - `region_radius` unchanged;
   - `params_json.drift = { heading, speed }`: degrees, and cells per game hour.

The water rule of 053 (a region centre is never a water cell) applies to the heart. A cloud crosses water freely.

### 2.2 Admin

`POST /admin/world-event` accepts `drift?: { heading: number, speed: number }`:
- **heading** is in degrees and normalised to `[0, 360)`;
- **speed** is in cells per game hour, from 0 to 20, and 0 means static.

For a drifting code:
- When `region.center` is given, it is the **heart**. The track is centred on it as in §2.1, with the admin's heading, or the best heading when none is given.
- `drift: { speed: 0 }` gives a static event, as before this slice.

### 2.3 Overlap

Two regions overlap when, at any instant both are shown, their centres are closer than `(r1 + r2) × REGION_EXTENT_FACTOR + A1 + A2`:
- an event is shown from `announce_at`, at `S` until it starts, to `ends_at`;
- `A` is each sway amplitude, 0 for a static region.

`regionsOverlap` becomes `tracksOverlap(a, b)`. It samples both positions every 15 game minutes over the common window, plus one cell of margin per step of travel, so the test stays conservative. Static regions reduce to today's test.

### 2.4 Rows already in the database

| Status at deploy | Behaviour |
| --- | --- |
| `announced`, `active` | Kept as they are: no `drift`, static at their centre until they end. Nobody sees a cloud jump. |
| `scheduled` | The next world-event tick gives every environment row without `drift` a track, with its stored centre as the heart. Its outline changes too: players never saw it. |
| `finished`, `cancelled` | Untouched. |

No migration and no boot data step.

## 3. Effects

Every 053 effect keeps its number. Every reader already passes an instant (`at`), and `WorldEventModifierCache.covering(code, cell, at)` now tests `regionContains(regionAt(entry.region, entry.starts_at, at), cell)`. Nothing else changes in the callers.

| Effect | Read at | Consequence of the drift |
| --- | --- | --- |
| Storm production × 0.7 | Each gather pulse, for the settlement's cell | Production drops from the pulse the storm reaches the settlement and recovers once it leaves. |
| Movement duration × 1.25 / 1.1 | Movement creation (and 068 legs, returns, rebases) | The cloud's position at creation decides. Unchanged rule, moving cloud. |
| Mist hides incoming attacks and spies | Each read of incoming, `movement:incoming` emission, map | An attack hides while the mist covers its target and reappears when it leaves. |
| Mist spy tier − 1 | Spy arrival | Destination covered at arrival. |
| Mist anonymises markers | `GET /world/markers` | Markers under the mist now. |
| Mist hides sightings (064), passage detection and territory (065) | Read or detection time | As above. |
| Misted movements cannot be targeted (068); ambushes still catch them | Action time | As above. |
| Occupier name hidden in the mist (070) | Read time | As above. |

When a mist leaves a settlement, its owner's incoming attacks to that settlement become visible. The server emits `movement:incoming` for each of them, as when a mist ends today, so the client does not wait for its next refetch (§4).

## 4. Tracking settlements under the cloud

The world-event tick (every 5 min) compares, for each active drifting event, the settlements covered now with `state_json.covered`, the list it stored at the previous tick: `city:<id>` / `outpost:<id>`.

| Change | Done |
| --- | --- |
| Settlement newly covered | Radio « MONDE » to the human owner: « La tempête radioactive atteint Ville (x, y) : production −30 %. » / « La brume recouvre Ville (x, y). » |
| Settlement no longer covered | « La tempête radioactive quitte Ville (x, y). » / « La brume se lève sur Ville (x, y). » For a mist, plus the `movement:incoming` emissions of §3. |

- System players get no radio.
- At `onStart` the list is filled without radio lines, because the start report covers them.
- At `onFinish` the mist emissions run for the settlements still covered.
- A missed tick only delays the lines, because the diff runs against the stored list.

### Start report

053's `world_event` report goes to every human player with a settlement **on the track**: `sweptCells` from the start to `ends_at`, not only the settlements covered at the start. It lists each settlement with its window from `coverWindow`:

« Une tempête radioactive dérive vers le nord-est et passera sur vos emplacements : Ville (12, 40) de 14:20 à 19:05 ; Avant-poste (18, 44) de 16:10 à 20:30. »

## 5. HTTP and API client

- **`WorldEventView.region`** gains:
  - `drift: { heading: number, cells_per_hour: number } | null`: the real-time speed, already divided by the game-time scale, so the web computes positions with `driftCenter` alone;
  - `current_center: Coordinates`: the cell under the centre at read time, used for links and cards.
- **`region.center`** is the start centre for a drifting event. It stays the only centre for a static one.
- **Admin create** accepts `drift` (§2.2). `world-event:overlap` covers tracks.
- **New error** `world-event:invalid-drift` (heading not finite, speed outside 0–20), with French copy.

## 6. Web UI

| Place | Change |
| --- | --- |
| Map, events layer | The region is drawn at `regionAt(…, now)`. The position is recomputed every 5 s. A cloud moves a few pixels a minute at normal zoom, so no tweening is needed. |
| Map, track | Dashed line from the current centre to the end of the track, with an arrowhead and a tick every game hour. Announced events show the whole track from `S`, and their outline is dashed (« en formation »). |
| Map, texture | The storm's hatch slides slowly along the heading and the mist's inner veil shifts with it. At most 4 redraws per second of the events layer only, paused while the tab is hidden, off with `prefers-reduced-motion`. |
| Hover card / cell drawer | « Se déplace vers le nord-est · 5 cases/h ». On a covered cell: « Quitte cette case vers 16:40 ». On an uncovered cell of the track: « Atteint cette case vers 14:20 » (`coverWindow`). |
| Minimap | Outline at the current position, plus the remaining track as a thin line. |
| Events page card | Direction and speed, « Voir sur la carte » to `current_center`, and « Passe sur vos emplacements » with each window. |
| City / outpost dashboard | Storm chip « Tempête −30 % · encore 2 h 10 » while covered, « Tempête dans 1 h 20 » when its window starts within 2 h. Same pair for the mist: « Brume · encore 1 h 05 » / « Brume dans 40 min ». |
| Legend | One row « Trajectoire ». |
| Announcement copy | « Une tempête radioactive se forme près de (42, 57) et dérivera vers le nord-est. » Compass words: nord, nord-est, est, sud-est, sud, sud-ouest, ouest, nord-ouest. |

`regionEventsAt` (`world-event/hooks.ts`) tests `regionAt(…, now)`. Coordinates use `CoordinatesLink` and durations use the shared formats (067).

## 7. Constants

In `core/world-event/constant/rules.ts`:

| Constant | Value |
| --- | --- |
| `DRIFT_SPEED_CELLS_PER_GAME_HOUR` | storm 5, mist 3 |
| `DRIFT_SPEED_JITTER` | ± 0.25 |
| `DRIFT_SWAY_AMPLITUDE_RADII` | 0.25 |
| `DRIFT_SWAY_WAVELENGTH_RADII` | 3 |
| `DRIFT_LOBE_TURN_MAX` | 0.5 (radian per radius travelled) |
| `DRIFT_HEADING_CANDIDATES` | 8 |
| `DRIFT_ADMIN_MAX_SPEED` | 20 |
| `DRIFT_APPROACH_NOTICE_MS` | 2 h (dashboard chip, game time) |

## 8. AI and system players

- System settlements are affected as today.
- The AI does not plan around clouds (053), nor wait for one to pass.

## Testing

| Area | Cases |
| --- | --- |
| Core `drift.ts` | Position at start, mid and end. Static when drift is null or speed is 0. Heading convention (0° north, 90° east). Sway zero at start and bounded by A. Outline seed stable along the track. Lobe turn bounded. `coverWindow` matches a brute-force check within one sample. `sweptCells` subset. Deterministic for equal inputs. |
| Planning | Heading that sweeps the most settlements chosen. Track kept inside the world. Length halved when no full track fits. Overlap of crossing tracks refused while parallel distant tracks pass. Admin heart, heading and speed 0. `invalid-drift`. |
| Rows at deploy | Announced and active rows without drift stay static. A scheduled row gets a track at the next tick, its stored centre used as the heart. |
| Effects | Storm production drops only while the storm covers the city at the pulse instant. A misted incoming attack hides then reappears as the mist moves off, with the `movement:incoming` emission. Spy tier at arrival. Markers. Duration multiplier from the position at creation. The 064, 065, 068 and 070 readers through the cache. |
| Tick | Reach and leave radio lines once each. Nothing for system players. Missed tick catches up. Finish emissions. |
| Report | Settlements on the track listed with their windows; settlements off the track not. |
| Web | Region drawn at the current position. Track and announced dashed outline. Reduced motion stops the texture. Hover-card lines. Dashboard chips (covered, approaching, absent). Minimap track. Events card windows. |

## Out of scope

- Clouds that turn, stop, grow, shrink, split or merge.
- A global wind shared by every cloud.
- Slowing a movement that crosses a cloud mid-route.
- The AI avoiding or exploiting clouds.
- Weather on individual cells. Clouds for other event kinds.

## Updates to other specs

| Spec | Change |
| --- | --- |
| [`053`](../053-world-events/spec.md) | Region: « Static for the event's duration » becomes « drifts along a track (071) ». Overlap rule on tracks. Start report recipients and copy. Map rows (position, track, texture). Out-of-scope line « Moving or growing regions » becomes « Growing regions ». A « (slice 071) » section pointing here. |
| [`044`](../044-world-map-revamp/spec.md) | Events layer redraw every 5 s. Track and legend row. |
| [`064`](../064-fog-and-reconnaissance/spec.md) / [`065`](../065-territory/spec.md) / [`068`](../068-halt-and-interception/spec.md) / [`070`](../070-occupation/spec.md) | Mist checks use the cloud's position at the instant of the read. |

## Files (expected)

- **Server core:**
  - `core/world-event/drift.ts` (+ spec);
  - `core/world-event/region-shape.ts` (shaped region with lobe turn);
  - `core/world-event/region.ts` (`tracksOverlap`, track picker);
  - `core/world-event/constant/rules.ts`;
  - `core/world-event/type.ts`;
  - `core/world-event/announcement.ts`.
- **Server app:**
  - `app/service/world-event.ts` (cache);
  - `app/command/world-event/{plan,tick,environment}.ts`;
  - admin create handler and validation;
  - the world-event view query.
- **Web:**
  - `modules/map/layers/events.tsx`;
  - `modules/map/minimap.tsx`;
  - `modules/map/page.tsx` (hover card);
  - `modules/world-event/{hooks.ts, page}`;
  - the city and outpost dashboard chips;
  - the legend.

## Numbers confirmed on review

1. Speeds: storm 5 and mist 3 cells per game hour, ± 25 %.
2. Sway of a quarter radius over three radii, and the lobe turn.
3. The scheduler aims at the most settlements swept.
4. A movement is slowed only when its origin or destination is covered at creation.
5. Radio lines on reach and leave.
6. Running announced or active events stay static.

## Implementation notes

Shipped as specified, with these choices and deviations:

**Core (`core/world-event/drift.ts`, `region-shape.ts`, `region.ts`)**

- `drift.ts` holds `driftCenter`, `regionAt`, `trackOf`, `coverWindow`, `sweptCells`, plus `realDrift` (stored game-hour speed → real-time speed, with the same `ceil(1 h / scale)` as the event durations) and `towardCompass` (« vers le nord-est », « vers l'est »), shared by the chat copy and the web. `driftCenter` and `sweptCells` take `{ sway: false }` for the scheduler's sweep count and the overlap test.
- `trackOf` takes an optional `from` instant, so the map can draw the remaining track only.
- `coverWindow.to` is the first sample after the last covered one, or `ends_at`. When lobes make a cell covered twice, the window spans both passes.
- `ShapedRegion` gains `seed` (the start centre and radius) and `turn` (radii travelled). Each harmonic's turn rate is seeded as `region:x:y:r:turn:k`. At the start a drifting outline is exactly the static outline of 053.
- **Overlap.** `tracksOverlap` samples the **sway-free** centres every 15 game minutes over the common shown window, then compares them to `(r1 + r2) × REGION_EXTENT_FACTOR + A1 + A2`, plus the travel of both clouds over one step as margin. A bounding-box test rejects distant tracks first. Two static regions reduce to `regionsOverlap`.
- `overlapProblem` checks regions against every pending event whose shown window (`announce_at` → `ends_at`) meets the candidate's. Before, it only checked those whose `starts_at` → `ends_at` windows overlapped.
- **Heart.** `pickRegionCenter` gains an `overlaps` predicate. The scheduler uses it to skip a heart that another pending cloud passes over while this one would sit there (treated as a static cloud over the shown window). Then `planTrack` fits the track.
- `planTrack` stores the heading rounded to 0.1° and the speed to 0.001 cell per game hour, and computes the fit and the sweep from those rounded values.

**Planning and admin**

- When no track fits even at a quarter length:
  - the **scheduler** throws `world-event:invalid-schedule`, so 053's planner pushes the start after the blocking events;
  - an **admin** create takes the best heading at full length, ignoring the world bounds and the other regions; the overlap rule then refuses it unless `force`;
  - a **legacy scheduled row** becomes static (`speed: 0`).
- `drift: { speed: 0 }` stores `drift: { heading, speed: 0 }`, not an absent drift, so the tick never mistakes it for a pre-071 row.
- A `drift` given for a non-environmental code is validated, then ignored.
- The admin page gains « Cap » and « Vitesse » fields.

**Rows already in the database (§2.4)**

- `assignLegacyTracks` runs first in each world-event tick, one transaction per row.
- Announced and active rows without `drift` are static through `driftingRegionOf`.

**Tick, reports, emissions**

- The world-event tick runs in this order:
  1. legacy tracks;
  2. overdue transitions;
  3. the coverage diff (`trackEnvironmentCoverage`, one transaction per event);
  4. planning;
  5. the cache reload.
- The radio lines go out as a new per-player WebSocket event `world-event:coverage` (`{ world_event_id, code, change: 'reached' | 'left', location, coordinates }`). The web composes the « MONDE » copy of §4 and refreshes that settlement's detail (storm production) and, for a mist, the incoming attacks.
- **Mist reveals.** 053 never emitted `movement:incoming` when a mist ended, despite the wording of §3.
  - For every incoming attack into a settlement the mist leaves, the server now re-runs `notifyIncomingAttack`, which applies Détection, the relic bonus and any other mist.
  - The same runs for the settlements still covered when an active mist finishes **or is cancelled**.
  - It runs after the commit, following a modifier reload, so an early finish no longer counts in the cache.
- **Start report.** The `world_event` report metadata gains `heading` (`null` when static) and `from` / `to` on each location.
  - A static cloud keeps 053's report: settlements inside at the start, 053 copy.
  - The web reads the windows from the report's moment, so an old report still reads « de 14:20 à 19:05 ».
- The chat start message of a drifting cloud adds its heading: « La tempête radioactive s'abat sur (x, y) et dérive vers … », « La brume recouvre la région de (x, y) et dérive vers … ». The announcement copy follows §6. Static clouds keep 053's copy.

**API**

- `region.current_center` is rounded and clamped to the world. For a finished event it is the position at its end.
- The admin view still shows the stored region (the start centre).

**Web**

- **Events layer.** It is now its **own Konva layer** (the fifth canvas), so the texture drift redraws nothing else.
  - The layer sits right above the terrain, which puts the clouds under the overlay and territory layers; before, they were drawn just above them.
  - The storm hatch slides along the heading at 3 px/s. The mist gains a denser inner veil that sways along the heading.
  - An announced cloud shows no texture motion.
- **Dashboard approach chip.** The 2 h notice is applied in real time, since the web has no game-time scale (the two match at scale 1, as in production).
- **Dashboard chips.** They are computed client-side from `GET /world-event`, replacing the city card's server `world_event` storm chip; the outpost card gets them too.
- **Hover card only.** The cell drawer never listed world events, so the drift lines are in the hover card only. A cloud that will reach the hovered cell adds « Tempête radioactive — Atteint cette case vers 14:20 ».
- **Moments and banner.**
  - « vers 16:40 » and « de 14:20 à 19:05 » reuse `formatGameTime` (« demain vers 01:05 »).
  - The banner names the cloud by `current_center`.
- **No migration.**

## Embellies et ensemencement (slice 076)

- The Embellies drift at 4 (rain), 3 (clear sky) and 8 (wind) cells per game hour.
- Their aim counts only active Players' settlements (action within 7 days), and a settlement an Embellie swept within 7 game days weighs half.
- The coverage tick writes their reach and leave lines; outposts get no clear-sky line. The storm reach line gives the Coupole's effective penalty, or « mais la trouée tient jusqu'à … » inside a Trouée.

See [`076`](../076-favourable-weather-and-seeding/spec.md).
