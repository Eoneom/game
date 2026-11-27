# Game richness — decisions (2026-11-27)

Outcome of an interview with the player about new content and systems. These decisions feed spec slices 048–054.

## Kept

| Idea | Decision |
| --- | --- |
| Battle wreckage | Yes |
| Exploration sites, events and stories | Yes — replaces the little-used plain « explorer » value; **tells stories through exploration** |
| Relics with strange powers | Yes — **the stories found while exploring explain how to build or gather each relic** |
| Quests and achievements | Yes — **better than a tutorial** |
| World events | Yes |
| Player profiles | Yes |
| Local resources per region | Maybe later (with the map rework) |

## Rejected

Beginner protection / vacation mode, resource sites to occupy, commander unit, active faction powers, territory / influence (skipped for now), alliance forum, public data export, battle-created special locations, premium bonuses.

## Battle wreckage

- After a battle, the **winner automatically hauls** a share of the wreckage of destroyed troops and defenses **up to their carriers' free capacity**.
- What the winner cannot carry **stays in the cell's storage, indefinitely**, until someone takes it — « if the opponent forgets it, it can be a nice surprise for another person ».
- Leftover wreckage is **hidden on the map**; a **spy report or an exploration of the cell reveals it**, then a **« Récupérer » movement** collects it. Anyone can collect it.

## Exploration: sites, events, stories

- Story form: **all of it** — short **events with 2–3 choices** (risky / careful / leave) with outcomes; **lore fragments** collected in a **« Journal »** (codex) that reveals story arcs and relic clues; and **authored multi-step story chains** (a fragment points to a location, which unlocks the next fragment…).
- Where: **visible « Sites d'intérêt »** on the map (bunkers, crashed convoys, collapsed towers…); sending troops there triggers events; sites **deplete after a few visits and new ones spawn**.
- Authoring: **hand-written French texts stored as data files in the repo** (no runtime AI generation).
- Content for the first release: **medium** — **6 relics** (one per faction flavour + neutral), **~40 site events**, **story quests for each chain**.
- Lore premise: **the Collapse was caused by humans** — **global warming** and the **development of artificial intelligence** — the **consequence of what we are doing today**. Two layers of ruins: the **old layer is our own era** (data centres, AI labs, climate and geo-engineering projects, the heat that kept rising); the second layer is **the Collapse years** (last-ditch projects, runaway AIs, failed climate fixes). The Singularity faction descends from those AIs. There is **no non-human civilisation**. Relics are prototypes from those two eras.
- Tone: **shown, not preached** — never a lecture; players piece it together from letters, logs, ads, messages and warnings found in the ruins. The realisation that « this was us » is the payoff of the Journal.

## Relics

- Obtained **both ways, per relic**: some are **rebuilt from fragments** (collected through exploration, each fragment telling part of its story) in a special building at a high cost; others are **dug up at a site** that a story chain reveals.
- Rarity: **a few copies per world** (e.g. 3 of each); first come, first served.
- Powers (all kinds, varying per relic): **passive bonus with a cost** (drawback), **active power** on a cooldown, **world effect** (changes the map, triggers events, reactivates another dormant relic), and powers that are **unknown (« ??? ») at first** until the holder researches or uses the relic; stories hint at them.
- Changing hands: **stolen in raids** — a successful attack on the holding city has a chance to steal it.
- Relics held are **not shown on public profiles**.

## Quests and achievements

All four: a **guided quest line** teaching the game step by step with resource rewards (« Objectifs » panel); **achievements** with tiers shown on profiles; **daily / weekly tasks**; **story quests** tied to the exploration chains.

## World events

All four kinds: **Ash Liturgy hordes** (« Nuit des cendres »: waves of system attacks on every city for 24–48 h, cooperative defense, server-wide score); **environmental** (radioactive storm, mist over a region: slower movements, lower production, hidden armies); **opportunities** (merchant caravan buying at a premium, crashed convoy to loot first, relic site surfacing); **story events** advancing the shared lore, announced to everyone.

## Player profiles

Public profile with **identity** (name, faction, alliance `[TAG]`, join date, ranks, number of cities), **achievements** (badges, tiers, dates) and **battle record** (attacks won/lost, defenses held, units destroyed, biggest battle). Relics and Journal progress are **not** shown.

## Writing rule

Documents never mention other games, by name or by comparison. Mechanics are described on their own terms.

## Delivery

Specs first (slices 048–054), the player reviews them, then implementation is orchestrated slice by slice with commits on `main`.
