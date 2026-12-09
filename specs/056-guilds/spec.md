# Slice 056 — Guilds (professions)

**Status**: Implemented. See [Implementation notes](#implementation-notes), [Follow-ups](#follow-ups) and the [Evidence index](#evidence-index).

**Index**: Guilds (professions)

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
| Ability (with [`055`](../055-world-generation/spec.md)) « Tracer une route » | With a Relais level 3, a member sends a convoy that lays a `road` feature along a path of up to 10 cells, once per week. Enabled: 055 shipped before this slice (see [Implementation notes](#implementation-notes)). |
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
- Exclusives show a guild badge in catalogues ([`043`](../043-catalogue-card-grids/spec.md)); **dormant ones are not listed** (player decision, 2026-11-28): catalogues show only the exclusives of the **player's own guild**, and nothing without a guild. Buildings sit in the « Spécial » family (no separate « Guilde » family); guild technologies keep their « Guilde » branch, visible to members only. **Troops and defenses the player still owns stay listed** while dormant (they keep fighting), greyed out with « En sommeil — rejoignez la guilde X ».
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
- Guild emblems (glyphs on the web). Art for the exclusives is done in [`047`](../047-original-artwork/spec.md): one picture per playable faction, `apps/web/public/guilds/<faction>/<code>.png`.
- Anti-abuse beyond strikes and limits (feeding between accounts stays with 038).

## Implementation notes

**Layering.** Pure rules in `core/guild` (`GuildService`: join / leave / cooldown, boost cost and multiplier, the `GuildBonuses` folded from the membership and the four guild technologies, strikes, take rules, deadlines, payout, Maison de négoce conversion). The rest of the game asks a `GuildPort` (`app/port/guild.ts`): `bonuses`, `assertUsable` (dormancy), `buildingLevel` (0 while dormant), `relayLevel`, `engineerSpeed`, `raisedCodes`, `membershipOf`, `profile`, and the completion triggers. `EngineGuildPort` (`adapter/guild/engine.ts`) binds it in production, `NeutralGuildPort` in every spec (`test-support/vitest-setup.ts`), so the existing suites stay untouched. Board commands live in `app/command/guild/*` (membership, board, params, triggers, tick, dormancy, exclusives, admin), views in `app/query/guild/*`, persistence in `PostgresGuildRepository` and `report_guild` (through the report repository).

**Codes.** The 22 exclusives are dotted neutral codes added to the existing enums (`BuildingCode.ARMY_BARRACKS = 'army.barracks'`…), with one entry in every exhaustive table (costs, requirements, characteristics, order, roles) and the same numbers for every faction. `GUILD_BUILDINGS / GUILD_TECHNOLOGIES / GUILD_TROOPS / GUILD_DEFENSES` give their guild, `GUILD_MAX_LEVEL` their cap (merged into `BUILDING_MAX_LEVEL`; technologies get the cap in `research` / `startTechnologyResearch`). `troop_faction` became partial: guild units belong to every playable faction (`TroopService.rosterFor`), are created at 0 with every human city and outpost, and stay out of `codesForFaction` (system rosters). Guild defenses are available to playable factions only; system players never research guild technologies nor build guild buildings. A new `TroopRole.ENGINEER` carries the « Ingénieur de chantier ». Faction names and descriptions are in `content/guilds/{confederation,symbiosis,bastion}.ts`, the shared French rules text in `content/guilds/rules.ts`; catalogue endpoints add `guild: { guild_code, guild_name, name, description, dormant }` to exclusive entries only.

**Membership and dormancy.** Leaving refunds in full what an exclusive was building, researching or recruiting and drops its waiting queue items (`app/command/guild/dormancy.ts`); every start / enqueue path calls `assertUsable` (`guild:dormant`, skippable when a queue advances). Dormant buildings and technologies give nothing (each effect reads the level through the port, which checks the owner's membership); dormant units and defenses keep fighting and moving.

**Passives and boosts** are applied where the slice they touch computes: building queue limit, cost and time (`start-upgrade`, `upgrade`); research cost, time and queue limit; defense build time; water production (folded into the owner's production multiplier of the breakdown); exchange order limit and convoy speed; carrier capacity (`getLogisticsModifier`), movement cap, troop attack (`getCombatModifiers`), defense structure and damage (`getFortificationMultiplier`); movement speed (`AppService.getGuildSpeedMultiplier`, folded into the relic speed multiplier at creation, return trips and the estimate: Convoyeurs boost without combat units, returning carriers, Relais routier at either end); espionage level and strength (`finish/spy.ts`); hidden wreckage on explored cells (`WorldWreckageQuery`); site rewards and the likely outcome of each choice (`expedition/finish.ts`, `expedition/view.ts`). The building and technology lists show the charged costs.

**Exclusives.** Brise-murs: the share of their attack that lands on defenses (defense life ÷ total life) counts twice (`combat-service.ts`). Bastion mobile: while one stands, the other defenses' life is ÷ 0.9. Atelier de réparation: `onDefensesLost` after a held defense. Caserne d'élite, Bibliothèque, Repaire: city levels read through the port. Ingénieurs: +5 % building speed each in the city (any owner), cap 50 %. Ombre: worth 3 scouts, Détection counted 0 below level 5 when only Ombres go. Charognard: × 2 on « Récupérer », reveals the wreckage of the cells crossed. Fouilleur: a second expedition on a public site, +25 % haul. Stratigraphie: an extra loose lore fragment roll when an outcome gave none. Rétro-ingénierie: faster studies. Maison de négoce (`POST /guild/house/convert`), own Surélévation (`POST /guild/raise`), Cartothèque (`POST /guild/mapper`) and « Tracer une route » (`POST /guild/road`) are guild actions.

**« Tracer une route » is enabled** (055 shipped): from a city with a Relais level 3, the fastest path to the chosen cell (1 to 10 steps) gets the `road` flag in `cell.features`, `world.road_revision` is bumped and is part of the `/world/terrain` key and ETag (`seed:generator_version:road_revision`), `WorldCellCache` reloads (terrain arrays and path finder), and `world:roads-updated` makes clients refetch the terrain. Verified: the ETag went from `…:1:0` to `…:1:1` and a 6-step route went from 3 to 6 road steps (distance 15 933 → 9 570).

**Board.** One `guild_job` row per job; `escrow_json` holds the water reward plus any held goods (Surélévation cost, Conversion input, Transport goods, Fortification cost); `waiting_for_json` holds what the trigger looks for (cell, city, target player, the delivery movement, stay start, fortification end, conversion output, payout city). Triggers: transport arrival (`Commande`, `Conversion`, deliveries of `Transport` / `Rapatriement` / `Récupération`, and pickups that send the carriers on as a new transport), collect arrival (salvage and wreckage repatriation leave for the requester's city), support or reinforcement arrival (stays and fortification timer), battle outcome (`Raid commandé`), spy success (report copied), expedition resolution (fragments copied), explore arrival (`Repérage`), and the direct « Livrer » of `Transfert de savoir`, `Accord de recherche`, `Surélévation`. Job `guild.tick` (every minute, every 5 s at least under `GAME_TIME_SCALE`) fails missed deadlines back to open with a strike, expires 7-day jobs with a refund and runs the stays; `guild.boost-fade` runs at the next 04:00 Europe/Paris (`objectivePeriod`) and reschedules itself.

**Support movement.** `MovementAction.SUPPORT` (« Soutenir »): non-combat troops to an own or same-faction human city, stationed like reinforcements until recalled (`finish/support.ts`), host notified with a `reinforcement` report. « Renfort à gages » lets the taker reinforce that same-faction city outside any alliance (`resolveReinforceTarget`). Empty carriers may travel for a pickup; the send wizard offers transport, support and reinforcement on faction cities.

**Objectives, profiles, admin, web.** Counters `guild_jobs_delivered` / `guild_jobs_posted`, Guide step `guide_guild` (« Choisir une guilde », metric `in_guild`, skippable) after `guide_command_center`, achievement `craftsman` « Homme de métier » (1 / 10 / 50). Public profiles show the guild in the player's faction name and the jobs delivered. `/admin/guilds` lists members, players under cooldown or strikes and open / taken jobs, with reset cooldown, clear strikes, fail and refund. Web: menu entry « Guildes », page `/guilds` (catalogue, « Ma guilde » with the boost gauge and purchase, exclusives and actions, « Quitter » with the cooldown it causes, « Tableau » with filters, « Prendre », per-service « Publier une commande » with the escrow preview, « Mes commandes »), header emblem with the boost, guild badges and « En sommeil — rejoignez la guilde X » on catalogue cards, `guild` report details, admin page.

### Judgment calls

- Dotted neutral codes in the existing enums rather than one code per faction, so numbers stay identical (§2); « +30 % over the best regular infantry » and « 3 × / 5 × the largest carrier » are fixed against the reference legionnaire and the 10 000 carriers.
- The player row also gets `guild_state_json` (exclusive cooldowns, board record, a received research agreement, recent defense losses); `building.raised` and `world.road_revision` are added for Surélévation and the terrain key.
- Surélévation is immediate (one level above the maximum; for buildings without a maximum, a level outside the city's level cap), paid 3 × the current level; the raiser's Atelier is busy for the next level's build time; one raised building per Atelier level per city.
- « Tracer une route » lays the road at once (no convoy movement), along the fastest path from the city.
- « Conversion »: the requester's input is held; the member delivers the converted output from their own stock at their Maison's rate when taking, and the held input leaves with the member's carriers.
- « Transport » / « Rapatriement »: the member sends empty carriers to the pickup (origin city or the requester's outpost) or collects the wreckage; the goods continue as a new transport. A missed deadline is not enforced while the goods are on their way.
- « Réparation »: losses of the last 72 h are remembered on the defender for every human player; the support team may be any non-combat troops.
- `guild:board-updated` goes to every connected player of the board's faction (anyone may post there), throttled to 5 s per board.
- Water production of the Marchands boost is shown with the owner's production modifier of the breakdown.

### Bugs found in earlier slices

None blocking. Two observations: transports cannot deliver into another player's city (only guild jobs now do), and the catalogue queue limits are web constants (`BUILDING_UPGRADE_QUEUE_LIMIT`), which do not know the Bâtisseurs and Méthode slots.

## Follow-ups

- Relais routier in outposts (outposts have no buildings yet): the relay only acts in cities.
- Rétro-ingénierie level 3 hint on the Reliquaire's « ??? » powers (`GuildBonuses.relic_hint` is computed, not shown).
- Cartothèque level 5: guardian strength of dig sites.
- « Sites visible from 50 % farther » (Fouilleurs): every active public site is already visible to everyone, so the passive has no effect yet.
- Heavy turret « high energy use »: defenses have no energy model.
- Fortification does not re-check the city's defense capacity at completion.
- Catalogue queue limits on the web ignore the Bâtisseurs and Méthode extra slots (the server accepts them).
- Guild emblems: glyph placeholders on the web. Exclusive art is done in [`047`](../047-original-artwork/spec.md) (`/guilds/<faction>/<code>.png`, viewer's faction via `apps/web/src/modules/guild/art.ts`).

## Game shell ([`057`](../057-game-shell/spec.md))

The header emblem became the HUD guild badge: glyph, « Élan +N % » and the time to the next fade at 04:00 Paris. The « Guildes » dock icon counts the taken jobs to deliver; a delivered job bursts on it. Job notifications are « GUILDE » radio messages.

## Terraforming ([`060`](../060-terraforming/spec.md))

A free Bâtisseurs « Ingénieur de chantier » can ride with an outpost improvement convoy (`engineer: true`, checked with `assertUsable`): the work on site takes half the time; the engineer comes home with the carriers. No board service for terraforming yet.

## Evidence index

| Area | Path |
| --- | --- |
| Domain | `apps/server/src/core/guild/{constant/code.ts,constant/exclusive.ts,constant/rules.ts,service.ts,type.ts,report.ts,error.ts}`, `core/guild/guild.spec.ts` |
| Content | `apps/server/src/content/guilds/{schema,rules,confederation,symbiosis,bastion,index}.ts`, `content.spec.ts` |
| Commands | `apps/server/src/app/command/guild/{membership,board,params,trigger,tick,schedule,dormancy,exclusive,admin,shared}.ts`, `board.spec.ts`, `app/test-support/guild-world.ts` |
| Queries | `apps/server/src/app/query/guild/{overview,board,view,admin}.ts` |
| Port / adapters | `apps/server/src/app/port/guild.ts`, `adapter/guild/{engine,neutral}.ts`, `app/port/repository/guild.ts`, `adapter/database/repository/guild.ts`, `adapter/job-queue/guild/jobs.ts` |
| Migration | `apps/server/src/adapter/database/migrations/00031_guilds.ts` |
| Support movement | `app/command/troop/movement/support-target.ts`, `finish/support.ts`, `app/saga/finish/support.ts` |
| Hooks in earlier slices | `start-upgrade.ts`, `upgrade.ts`, `start-research.ts`, `research.ts`, `start-recruit.ts`, `recruit.ts`, `start-build.ts`, `build.ts`, `create.ts`, `shared.ts`, `finish/{transport,collect,reinforce,spy,explore}.ts`, `apply-battle-outcomes.ts`, `expedition/{finish,resolve}.ts`, `expedition/view.ts`, `exchange/place.ts`, `relic/study.ts`, `core/combat/combat-service.ts`, `app/service.ts`, `world/terrain.ts` |
| HTTP / WS | `web/handler/guild/{index,exclusive-info}.ts`, `web/handler/admin/guilds/index.ts`, `web/router.ts`, `web/ws.ts` |
| API client | `packages/api-client/src/endpoints/guild/*`, `endpoints/admin/guilds.ts`, `endpoints/shared/guild-exclusive.ts`, `types/report-guild.ts`, `events.ts` |
| Web | `apps/web/src/modules/guild/*`, `routes/guilds.tsx`, `modules/admin/guilds/page.tsx`, `routes/admin/guilds.tsx`, `modules/communication/report/guild-details.tsx`, `ui/catalogue/card.tsx`, `ui/header/index.tsx`, `ui/nav/menu/index.tsx`, `modules/movement/send/actions.ts` |
| Tests | `core/guild/guild.spec.ts`, `content/guilds/content.spec.ts`, `core/combat/guild-combat.spec.ts`, `app/command/guild/board.spec.ts`, `web/handler/world/map-handlers.spec.ts`, `apps/web/src/modules/guild/page.test.tsx` |

**Verification** on a scratch copy of the game database (`eoneom_056_check`, migrated 00030 → 00031, server on port 3100 with `GAME_TIME_SCALE=500`, five Confédération players and one Symbiose player): join, `guild:already-member`, leave with a recruitment of « Garde d'élite » cancelled and fully refunded, `guild:dormant` on recruiting and upgrading, `guild:cooldown`, admin reset; boost bought (3 steps, 14 000 water, `guild:boost-max`), faded 3 → 2 and 1 → 0 with the `boost_faded` report and the next fade at 04:00 Paris; passives: Bâtisseurs 4 waiting upgrades, Savants research 3 000 / 4 000 → 2 700 / 3 600, Marchands 5 open orders on a level-3 trading post, Convoyeurs capacity 11 000 → 13 200, Armée movement cap 10 → 11, Gardiens 10 ramparts 319 s → 240 s (at scale 1), Fouilleurs likely outcome on each choice, Ombres hidden wreckage seen (and not after leaving); services delivered through their real triggers: Chantier assisté (support stay), Commande (transport), Transport (pickup then delivery), Espionnage commandé (spy report copied), Raid commandé (battle), Expédition commandée (expedition), Récupération (collect then transport), plus Transfert de savoir and Accord de recherche (« Livrer »); a missed deadline reopened the job with a strike and `guild:struck`; cancel and 7-day expiry refunded the escrow; profile, admin list and guild reports checked; migration down then up, copy dropped.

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
10. **« Tracer une route » ships disabled** until 055 is implemented. *(055 shipped first: the ability is enabled.)*
11. Migration number **00031** assumes 055 lands first; renumber if not.

## UI consistency (slice 067)

Job card: target cells are coordinates links, goods, rewards and escrow show resource icons, requester and taker are `PlayerLink`s; « Rendre » asks for confirmation (« Vous recevez un avertissement. »); leaving a guild uses the shared `ConfirmButton`; the job form and the conversion result use resource icons.

## Fog and reconnaissance (slice 064)

« Repérage » and the Fouilleurs' weekly site reveal go through `revealCells`; accepting a job (« Expédition commandée » included) maps its target cell for the member; Ombre-only reconnaissances and missions are hidden from sightings and targets below Détection 5; the salvager reveals wreckage on known cells only; roads can only be traced over known cells (`world:cell-unknown`). See [`064`](../064-fog-and-reconnaissance/spec.md).

## Territory (slice 065)

Spy movements made of Ombres alone raise passage alerts only from the owner's Détection 5. See [`065`](../065-territory/spec.md).

## Halte, redirection et interception (slice 068)

Guild deliveries can be neither halted nor redirected; other job movements can (the job waits). A wiped delivery fails its job with the usual strike, failure report and radio line, as a missed deadline. Ombre-only movements are hidden from interception below Détection 5 and from ambushes below the ambusher's Détection 5; the Caravane blindée rule applies to redirections. See [`068`](../068-halt-and-interception/spec.md).

## Agrandissement de la ville (slice 074)

Surélévation refuses the Agrandissement (`guild:invalid-params`) on both paths, the « Surélévation » service of the board (`GuildServiceCode.RAISE`) and the own raise (`POST /guild/raise`): a raised level would add 50 levels to the cap for free. Engineers and guild cost bonuses apply to it like to any building upgrade. See [`074`](../074-city-extension/spec.md).
