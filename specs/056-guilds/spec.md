# Slice 056 — Guilds (professions)

**Status**: Planned.

## Summary

A **Guild** is a **profession** a player chooses: what they are good at, beside the **Alliance** ([`033`](../033-alliances/spec.md)), which stays the team they play with. There are **eight guilds**, four economic and four military:

| Code | Guild (neutral name) | Domain |
| --- | --- | --- |
| `builders` | Bâtisseurs | buildings |
| `scholars` | Savants | research |
| `merchants` | Marchands | water and trade |
| `haulers` | Convoyeurs | carriers and logistics |
| `army` | Armée | attack |
| `wardens` | Gardiens | defenses |
| `diggers` | Fouilleurs | sites, fragments and relics |
| `shadows` | Ombres | espionage and wreckage |

A guild member gets:

- a **passive bonus**, always on;
- **2–3 exclusive** units, buildings, defenses or technologies;
- a **fading boost**, bought with water, that raises the guild's bonus step by step and loses one step each day;
- access to the **guild board**, where other players of the same faction post paid jobs that only members of that guild can take and deliver.

Every playable faction has the same eight guilds with the same rules; each faction **names them its own way** and dresses the exclusives in its own style.

**Depends on**: [`004`](../004-faction-domain/spec.md), [`007`](../007-buildings-upgrade-queue/spec.md), [`008`](../008-technology-research/spec.md), [`009`](../009-troops-stationary/spec.md), [`010`](../010-troop-movement-combat/spec.md), [`012`](../012-communication-reports/spec.md), [`017`](../017-realtime-websocket/spec.md), [`029`](../029-city-defenses/spec.md), [`030`](../030-intelligence/spec.md), [`033`](../033-alliances/spec.md), [`035`](../035-faction-exchange/spec.md) (water), [`048`](../048-battle-wreckage/spec.md), [`049`](../049-exploration-sites-events/spec.md), [`050`](../050-relics/spec.md).

## Decisions (locked)

Outcome of an interview with the player (2026-11-28).

| Topic | Decision |
| --- | --- |
| Nature | A **profession**, one per player. Alliances stay the player-made teams. |
| Guilds | **All eight**: Bâtisseurs, Savants, Marchands, Convoyeurs, Armée, Gardiens, Fouilleurs, Ombres. |
| Benefits | **Exclusive units/buildings**, **paid fading boosts**, **services to other players**. No ranks inside a guild. |
| Joining | **At any time**, from the Guilds page; not part of signup. Having no guild is allowed. |
| Switching | **Growing cooldown** (3 days × number of past changes); on leaving, **exclusives go dormant**. |
| Factions | **Same guilds, faction flavour**: same rules, faction-specific names and looks. |
| Services | A **guild board**: requesters post jobs, any member of that guild takes one, **water held in escrow**, the **member must deliver** before a deadline. |
| Boosts | **Empire-wide**, paid in **water**, one step lost **per day at 04:00** (Paris). |
| Content | **Richer**: per guild a passive bonus, 2–3 exclusives, one boost and two board services. |

## Vocabulary (to add to `CONTEXT.md` on implementation)

`CONTEXT.md` lists « guild » under _Avoid_ for **Faction** and **Alliance**; keep it there and add:

> **Guild**: A profession a Player chooses (Bâtisseurs, Savants…). It gives a passive bonus, exclusives, a fading boost and access to its board. A Player belongs to at most one Guild. Not a team: members do not share chat, resources or vision.
> _Avoid_: alliance, clan, order (as a team)
>
> **Guild board** (*tableau de guilde*): Per guild and faction, the list of paid jobs posted by any Player of that faction and taken by a member of that Guild.
>
> **Job** (*commande*): One board entry: a service, its parameters, a water reward held in escrow, a deadline.
>
> **Boost** (*élan*): A guild's temporary empire-wide bonus, bought in steps with water, losing one step per day.
>
> **Dormant** (*en sommeil*): State of a former member's exclusives: they exist but give no effect and cannot be built, recruited or upgraded.

## 1. Membership

### Joining and leaving

- `POST /guild/join { guild_code }`: allowed for any human player without a guild whose cooldown has expired. System players never join guilds.
- `POST /guild/leave`: refused while the player holds a taken job (`guild:job-in-progress`); they must deliver or abandon it first ([§5](#5-guild-board)).
- Joining another guild requires leaving first; there is no direct switch.
- On leave: the boost is lost, the passive bonus stops, exclusives become **dormant** ([§1](#dormant-exclusives)), open jobs the player posted **as requester** stay open.

### Cooldown

`guild_change_count` counts every **leave**. After a leave, joining any guild is blocked for **3 days × guild_change_count** (`guild:cooldown`, with `available_at`). The first join is free. Rejoining the same guild follows the same rule. Durations scale with `GAME_TIME_SCALE`.

| Leaves so far | Wait before next join |
| --- | --- |
| 1 | 3 days |
| 2 | 6 days |
| 3 | 9 days |

### Dormant exclusives

| Exclusive kind | While dormant | On rejoining the same guild |
| --- | --- | --- |
| Unit | Stays in the army, fights, moves and can be sent away as usual; **cannot be recruited**; a queued recruitment is cancelled with a full refund. | Recruitable again. |
| Building | Keeps its level, **gives no effect**, cannot be upgraded; queued upgrade cancelled and refunded. | Effects resume at its level. |
| Defense | Stays built and **keeps fighting** (a wall does not vanish), cannot be built further; queue refunded. | Buildable again. |
| Technology | Keeps its level, **gives no effect**, cannot be researched; queue refunded. | Effects resume. |

Joining a **different** guild leaves the old guild's exclusives dormant; they wake only if the player returns.

## 2. Faction names

Rules and numbers are identical; names, descriptions and unit art differ. Authored as content (`apps/server/src/content/guilds/`), French, same tone rules as [`051`](../051-lore-and-story-content/spec.md) (fictional, shown not preached, never naming real companies, people, places or years).

| Guild | La Confédération | La Symbiose | L'Ordre du Bastion |
| --- | --- | --- | --- |
| `builders` | Corps des Bâtisseurs | Les Tisseurs de Racines | Maîtres d'Œuvre du Bastion |
| `scholars` | Cercle des Savants | Les Liseurs de Spores | Archivistes de l'Ordre |
| `merchants` | Ligue des Marchands | Les Échangeurs de Sève | Intendance du Bastion |
| `haulers` | Compagnie des Convoyeurs | Les Porteurs du Mycélium | Train des Équipages |
| `army` | Légion Franche | Les Crocs de la Canopée | Chevaliers de la Brèche |
| `wardens` | Garde des Remparts | Les Gardiens de l'Écorce | Frères du Mur |
| `diggers` | Société des Fouilleurs | Les Fouisseurs | Ordre des Reliquaires |
| `shadows` | Les Ombres | Les Mues Silencieuses | Les Inquisiteurs Gris |

Exclusive units, buildings, defenses and technologies have a **neutral code and stats** ([§3](#3-guild-content)) and a **per-faction name and description** in the content files (e.g. `army.breacher` is « Brise-murs » for La Confédération, « Bélier d'écorce » for La Symbiose, « Masse de la Brèche » for L'Ordre du Bastion). The implementation writes the faction names for every exclusive; they are reviewed with the content (checklist of 051 §10).

## 3. Guild content

Numbers are a first balance pass. « Boost » values are the **maximum** (10 steps, [§4](#4-boosts)). Exclusives follow the existing pricing, requirement and queue rules of their kind ([`014`](../014-requirements-pricing/spec.md)); each also requires guild membership.

### Bâtisseurs (`builders`)

| Element | Rule |
| --- | --- |
| Passive | **+1 building queue slot** in every city. |
| Boost | Building time ÷ up to **2** (110 % → 200 % build speed). |
| Building `builders.workshop` « Atelier d'architecture » (max 5) | Unlocks **Surélévation**: raise one building **one level above its maximum** (one building per city per Atelier level), at 3 × the cost of the last level. |
| Unit `builders.engineer` « Ingénieur de chantier » (non-combat, carrier 0) | Sent with a `support` movement to an own or **same-faction** city, stays there and speeds its building queue by **+5 % each** (cap +50 %) until recalled. |
| Technology `builders.prefab` « Préfabrication » (max 10) | −3 % building cost per level. |
| Service A « Chantier assisté » | Requester names a city and a duration (6–48 h). Delivered when the member's engineers (count chosen by requester, 2–10) **arrive and stay** for the duration. |
| Service B « Surélévation » | Requester names a city and building. Delivered when the member spends one Surélévation use **on the requester's building**; the requester's resources pay the level, the member's Atelier is busy for the build time. |

### Savants (`scholars`)

| Element | Rule |
| --- | --- |
| Passive | **−10 % research cost**. |
| Boost | Research time ÷ up to **2**. |
| Building `scholars.library` « Bibliothèque » (max 10) | +4 % research speed per level; level 5 unlocks Transfert de savoir. |
| Technology `scholars.reverse` « Rétro-ingénierie » (max 5) | Relic study ([`050`](../050-relics/spec.md)) 15 % faster per level; level 3 shows the first hint of a hidden « ??? » power. |
| Technology `scholars.method` « Méthode » (max 10) | One extra research queue slot at levels 5 and 10. |
| Service A « Transfert de savoir » | Requester names one technology. Delivered when the member, **at least 2 levels above** the requester in it, confirms: the requester gains **one level** instantly. One transfer per member per **7 days**; never on guild technologies. |
| Service B « Accord de recherche » | Requester names a duration (3–14 days). On delivery the requester's research costs **−(member's Bibliothèque level × 2) %** for the duration (no stacking: one agreement at a time). |

### Marchands (`merchants`)

| Element | Rule |
| --- | --- |
| Passive | **+2 open Bourse orders** per city; exchange convoys ([`035`](../035-faction-exchange/spec.md)) **25 % faster**. |
| Boost | Water production up to **× 2**. |
| Building `merchants.house` « Maison de négoce » (max 10) | **Converts** plastic, mushroom and plasma into one another at **(60 + 3 × level) %** value (plasma counts 4 ×), up to 20 000 units per level per day. |
| Unit `merchants.caravan` « Caravane blindée » (carrier, capacity 3 × the faction's largest carrier, speed 0.75, high defense) | Only used for exchange convoys and board deliveries; cannot attack. |
| Service A « Commande » | Requester names resources and amounts (plastic, mushroom, plasma) and a city. Delivered when the member's convoy **arrives** with the goods. |
| Service B « Conversion » | Requester names amounts to convert and sends them; delivered when the member runs them through their Maison de négoce and the result **arrives** back. |

### Convoyeurs (`haulers`)

| Element | Rule |
| --- | --- |
| Passive | **+20 % carrier capacity**; returning carriers **+25 % speed**. |
| Boost | Non-combat movement speed up to **× 2**. |
| Unit `haulers.megahauler` « Mégaporteur » (carrier, capacity 5 × the faction's largest carrier, speed 0.6) | Hauls for every movement kind that carries resources. |
| Building `haulers.relay` « Relais routier » (max 5, in cities and outposts) | Movements **leaving or reaching** a city or outpost with a relay go **+5 % per level** faster. |
| Ability (with [`055`](../055-world-generation/spec.md)) « Tracer une route » | With a Relais level 3, a member sends a convoy that lays a `road` feature along a path of up to 10 cells, once per week. Ships disabled until 055 is implemented. |
| Service A « Transport » | Requester names an origin city they own, a destination (own or same-faction city) and the amounts; the member's carriers pick up and **deliver**. Resources in transit are the requester's; if the convoy is lost in battle, they are lost and the job fails without strike. |
| Service B « Rapatriement » | Requester names an outpost or a wreckage cell (048) they can access; delivered when the member's carriers bring its resources to the requester's chosen city. |

### Armée (`army`)

| Element | Rule |
| --- | --- |
| Passive | **+1 movement** in the cap ([`028`](../028-command-center-shelter/spec.md)). |
| Boost | Troop **attack** up to **× 1.5** (105 % → 150 %, [§4](#4-boosts)). |
| Unit `army.elite` « Garde d'élite » | Strongest line infantry of the faction (+30 % attack and defense over its best regular infantry, 1.5 × cost). |
| Unit `army.breacher` « Brise-murs » | Siege unit: **× 2 damage against defenses**, weak against troops. |
| Building `army.barracks` « Caserne d'élite » (max 10) | −3 % recruitment time per level for every unit. |
| Service A « Renfort à gages » | Requester names a city and a minimum combat power and duration (6–48 h). Delivered when the member's troops **arrive and stay** (as a `reinforce` movement, allowed outside alliances for this job). |
| Service B « Raid commandé » | Requester names a target city of **another faction**. Delivered when a **victorious attack** by the member on that target is reported before the deadline. Loot stays with the member. |

### Gardiens (`wardens`)

| Element | Rule |
| --- | --- |
| Passive | Defense build time **−25 %**. |
| Boost | Defense **structure and damage** up to **× 1.5**. |
| Defense `wardens.bulwark` « Bastion mobile » | Heavy defense with high structure that **absorbs 10 %** of damage aimed at other defenses. |
| Defense `wardens.heavy_turret` « Tourelle lourde » | Highest-damage defense of the faction, high energy use. |
| Building `wardens.repair` « Atelier de réparation » (max 10) | After a defense, **restores (5 × level) %** of the defenses destroyed in that battle. |
| Service A « Réparation » | Requester names a city that lost defenses in the last 72 h. Delivered when the member sends engineers there (a `support` movement) and they stay 6 h: the requester recovers 30 % of those defenses. |
| Service B « Fortification » | Requester names a city, a defense and a count, and pays its cost in escrow. Delivered when the member's support team arrives; the defenses are built in the requester's city at the member's build speed. |

### Fouilleurs (`diggers`)

| Element | Rule |
| --- | --- |
| Passive | Site events ([`049`](../049-exploration-sites-events/spec.md)) show **one extra hint** on each choice (the likely outcome); sites are **visible from 50 % farther**. |
| Boost | Site event rewards up to **× 2**. |
| Unit `diggers.digger` « Fouilleur » (non-combat, carrier) | In an expedition, **+1 site visit** before the site depletes for the sender and **+25 % haul**. |
| Building `diggers.mapper` « Cartothèque » (max 5) | Each level reveals **one random hidden site of a story chain** step region in the Journal, once per week; level 5 lets dig sites ([`050`](../050-relics/spec.md)) show their guardian strength. |
| Technology `diggers.stratigraphy` « Stratigraphie » (max 10) | +2 % chance per level that a site event gives a lore fragment. |
| Service A « Expédition commandée » | Requester names a site. Delivered when the member's expedition **resolves** there; resources go to the member, and a **copy of any fragment found** is added to the requester's Journal. |
| Service B « Repérage » | Requester names a cell and radius (≤ 10). Delivered when the member explores it: sites and wreckage in the area become known to the requester. |

### Ombres (`shadows`)

| Element | Rule |
| --- | --- |
| Passive | **+1 espionage level** for spy rolls ([`030`](../030-intelligence/spec.md)); hidden wreckage ([`048`](../048-battle-wreckage/spec.md)) is visible on every **explored** cell. |
| Boost | Spy strength and salvage hauling up to **× 2**. |
| Unit `shadows.shade` « Ombre » (spy) | Spy unit worth **3 regular spies** and **invisible to Détection** below level 5. |
| Unit `shadows.scavenger` « Charognard » (carrier) | Salvage carrier: **× 2 capacity on « Récupérer »** movements, sees wreckage on the cells it crosses. |
| Building `shadows.den` « Repaire » (max 5) | Incoming spies on this city **−10 % per level** chance to succeed. |
| Service A « Espionnage commandé » | Requester names a target of another faction. Delivered when the member's spy report on it is **successful**; the report is copied to the requester. |
| Service B « Récupération » | Requester names a wreckage cell. Delivered when the member's salvage **arrives** at the requester's chosen city. |

## 4. Boosts

- One boost per member, for their guild only, **empire-wide** (all cities and outposts).
- **10 steps.** Economic guilds (Bâtisseurs, Savants, Marchands, Convoyeurs, Fouilleurs, Ombres): **+10 % per step**, 110 % → 200 %. Military guilds (Armée, Gardiens): **+5 % per step**, 105 % → 150 %.
- `POST /guild/boost { steps }` buys one or more steps at once; each step costs `BOOST_STEP_COST × n²` water, where `n` is the step reached (1–10). With `BOOST_STEP_COST = 1 000`: step 1 costs 1 000, step 5 costs 25 000, step 10 costs 100 000; 0 → 10 costs 385 000.
- Water is taken from one city chosen by the player (`city_id`), or refused with `guild:not-enough-water`.
- **Fade**: every day at **04:00** (Paris, the 052 reset time) every boost **loses one step**. A job `guild.boost-fade` runs it.
- The boost **ends** on leave. It is shown in the header next to the faction, with the next fade time.

## 5. Guild board

One board **per guild and per faction**. Anyone of that faction (member or not, including members of other guilds) can post; only members of **that** guild can take jobs. A player cannot take their own job.

### Life of a job

| State | Meaning |
| --- | --- |
| `open` | Posted; reward (water) and any required resources held in escrow from the requester's chosen city. |
| `taken` | A member took it; the **delivery deadline** starts (per service, default **48 h**, « Raid commandé » and « Renfort à gages » 72 h). |
| `delivered` | The server saw the completion trigger ([§3](#3-guild-content)): reward moves to the member's chosen city, minus a **5 % guild tax** (destroyed: a water sink). |
| `failed` | Deadline passed: the job goes back to `open` (same escrow, new taker possible); the member gets a **strike**. |
| `cancelled` | Requester cancelled an `open` job: escrow refunded in full. A `taken` job cannot be cancelled. |
| `expired` | Open for **7 days** without a taker: refunded. |

- **Abandon**: the taker may give a job back before the deadline → `open`, with a strike.
- **Strikes**: 1 strike → cannot take jobs for 24 h; 3 strikes within 30 days → 7 days. Durations scale with `GAME_TIME_SCALE`.
- **Limits**: a requester has at most **5 open jobs**; a member holds at most **2 taken jobs**.
- **Board view**: service, requester `[TAG] Name`, parameters (city coordinates shown only to members), reward, posted date, deadline length, requester's delivered/failed history; member's own record (delivered, failed, strikes).
- **Completion triggers** are server-side events of other slices (movement arrival, battle report, spy report, building or research completion); the job holds the ids it is waiting for so the trigger can find it.
- The minimum reward per service is set in content (e.g. « Transfert de savoir » ≥ 10 % of the technology level's cost converted to water at the last Bourse prices, or a fixed floor of 500 water when no price exists).

## 6. API

| Method | Path | Notes |
| --- | --- | --- |
| `GET` | `/guild` | Catalogue (8 guilds with the faction names, passive, boost, exclusives, services), the player's guild, boost, cooldown, strikes. |
| `POST` | `/guild/join` | `{ guild_code }`. Errors: `guild:already-member`, `guild:cooldown`, `guild:system-player`. |
| `POST` | `/guild/leave` | Errors: `guild:not-member`, `guild:job-in-progress`. |
| `POST` | `/guild/boost` | `{ steps, city_id }`. Errors: `guild:not-member`, `guild:boost-max`, `guild:not-enough-water`. |
| `GET` | `/guild/board/:guild_code` | Open jobs of that guild in the player's faction, plus the player's own posted and taken jobs. |
| `POST` | `/guild/board/:guild_code/job` | `{ service_code, params, reward, city_id }`. Validates parameters per service; escrows. |
| `POST` | `/guild/job/:id/take` | Members only. Errors: `guild:job-not-open`, `guild:own-job`, `guild:taker-limit`, `guild:struck`, `guild:service-requirement` (e.g. not 2 levels ahead). |
| `POST` | `/guild/job/:id/abandon` | Taker only. |
| `POST` | `/guild/job/:id/cancel` | Requester only, `open` jobs. |
| `POST` | `/guild/job/:id/deliver` | For services delivered by a direct action (« Transfert de savoir », « Accord de recherche », « Surélévation »). Movement- and report-based services complete on their own. |

Exclusives appear in the existing building, technology, troop and defense endpoints with `guild_code` and `dormant: boolean`.

**Admin** ([`021`](../021-admin-operator-tools/spec.md)): `/admin/guilds` lists members per guild and faction, boosts, open and taken jobs; actions: reset cooldown, clear strikes, force-fail or refund a job.

## 7. Reports, realtime and objectives

- New report type `guild`: job taken, delivered, failed, cancelled, expired (to both sides as relevant); boost faded to zero.
- WebSocket: `guild:boost-changed`, `guild:job-updated` (to requester and taker), `guild:board-updated` (throttled, to the board's guild members of that faction).
- Objectives ([`052`](../052-quests-and-achievements/spec.md)): new counters `guild_jobs_delivered`, `guild_jobs_posted`; a guide step « Choisir une guilde » after the Command Center step; achievements « Homme de métier » (deliver 1 / 10 / 50 jobs, Bronze / Argent / Or).
- Profiles ([`054`](../054-player-profiles/spec.md)): the guild (faction name) and the delivered-jobs count are shown publicly.

## 8. Web UI

- **Left menu** entry « Guildes » (empire section).
- **Page `/guilds`**: without a guild, eight cards (faction name, domain, passive, boost, exclusives, services) with « Rejoindre »; cooldown shown when active. With a guild: header card (name, passive, boost gauge with steps, next fade, « Renforcer l'élan » with cost per step and city select), exclusives list with links to their pages, « Quitter » with the cooldown it will cause.
- **Board** tab: guild select (all eight, for posting), open jobs with filters by service, « Prendre » for members, « Publier une commande » form per service (parameters, reward, city that pays, preview of the escrow), « Mes commandes » (posted and taken, with deadline countdown and status).
- Exclusives show a guild badge in catalogues ([`043`](../043-catalogue-card-grids/spec.md)); dormant ones are greyed out with « En sommeil — rejoignez la guilde X ».
- Header ([`041`](../041-app-shell-navigation/spec.md)): small guild emblem with the boost percentage.

## 9. Persistence

Migration `00031_guilds` (after 055's `00030`):

- `player`: `guild_code` (text, nullable), `guild_joined_at`, `guild_left_at`, `guild_change_count` (int, default 0), `guild_boost_steps` (smallint, default 0), `guild_strikes_json`.
- `guild_job`: `id`, `faction_code`, `guild_code`, `service_code`, `requester_id`, `taker_id`, `status`, `params_json`, `reward_water`, `escrow_json`, `payer_city_id`, `posted_at`, `taken_at`, `deadline_at`, `resolved_at`, `waiting_for_json`.
- Exclusive buildings, technologies, troops and defenses reuse their existing tables with new codes.

## Testing

| Area | Tests |
| --- | --- |
| Membership | Join, leave, cooldown 3 × n days, no join while job taken, system players refused. |
| Dormancy | Each exclusive kind dormant on leave, queues refunded, effects stop (defenses still fight), wake on rejoin of the same guild only. |
| Boost | Step cost formula, max step, fade at 04:00 Paris, empire-wide application per guild, ends on leave. |
| Passives | Each of the eight passives applied in its slice's computation. |
| Exclusives | Requirements include membership; each exclusive's effect. |
| Board | Escrow on post, take rules (member, not own, limits, strikes, service requirement), each service's completion trigger, 5 % tax, deadline failure reopening with strike, abandon, cancel, expiry refund. |
| Factions | Names per faction from content; same numbers. |
| Web | Guild cards, join/leave flow, boost purchase, board post/take, dormant badges. |

## Out of scope

- Ranks, guild masters, guild chat or collective guild goals.
- Cross-faction boards.
- Guild-vs-guild competition or rankings.
- Art for exclusives and guild emblems (047 follow-up; placeholders).
- Anti-abuse beyond strikes and limits (feeding between accounts stays with 038).

## Evidence index (expected paths)

| Area | Path |
| --- | --- |
| Domain | `apps/server/src/core/guild/*` |
| Content | `apps/server/src/content/guilds/*` (names, exclusives, services, per faction) |
| Commands / queries | `apps/server/src/app/command/guild/*`, `apps/server/src/app/query/guild/*` |
| Migration | `apps/server/src/adapter/database/migrations/00031_guilds.ts` |
| Web | `apps/web/src/modules/guild/*`, `apps/web/src/routes/guilds.tsx` |

## Assumptions (confirm on review)

1. **Leaving counts as a change**; the first join is free; rejoining the same guild also waits.
2. **Dormant defenses still fight**, dormant units still fight and move; dormant buildings and technologies give no effect.
3. **Boost cost** `1 000 × n²` water per step (385 000 for a full boost); about 22 days of one level-10 Purificateur. Tuned later.
4. **Military boosts are capped at 150 %** (5 % steps) so PvP stays fair; economic boosts reach 200 %.
5. **5 % guild tax** on delivered rewards is destroyed, as a water sink.
6. **Default deadline 48 h**, 72 h for « Raid commandé » and « Renfort à gages ».
7. **Strikes**: 24 h ban per strike, 7 days at 3 strikes within 30 days.
8. **« Renfort à gages » allows reinforcing a same-faction city outside one's alliance** for the job's duration only.
9. The **guild and delivered-jobs count are public** on profiles.
10. **« Tracer une route » ships disabled** until 055 is implemented.
11. Migration number **00031** assumes 055 lands first; renumber if not.
