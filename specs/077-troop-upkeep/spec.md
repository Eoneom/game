# Slice 077 — Entretien des troupes

**Status**: Implemented on `main` (slice 077): migration `00046_troop_upkeep` (`player_upkeep`, level-0 `refectory` and `rationing` / `field_rations` rows, `report_upkeep`), the boot step `troop_upkeep_letter`, the `troop.upkeep` job (charged after 72 real hours of display only), Shortage and Desertion, « Démobiliser », the Réfectoire, Rationnement and Vivres de campagne, the HUD, production, troop page and report UI, and the AI rules of §6. See [Implementation notes](#implementation-notes).

**Index**: Entretien des troupes: units eat mushroom (1 % of their value per game hour) paid by the cities; shortage, then slow desertion; Réfectoire, Rationnement and Vivres de campagne reduce it; « Démobiliser »

## Summary

Today a unit costs plastic and mushroom once, at recruitment, and nothing afterwards. Army size is bounded only by the recruitment queue and by how long a Player is willing to wait.

- **Armies only grow.** No rule ever makes a large army expensive to keep, so the best long-term plan is always « recruit more ». The owner asked for upkeep costs that limit army size, with technologies that lower them and a building that lowers them for troops in garrison.
- **Production dwarfs armies today.** The live alpha was measured on 2026-12-09, aggregates only. It has 3 human Players, 2 System-controlled Players and 5 cities, and the world is about 10 days old:
  - the city production below is estimated from building levels, cell coefficients, Économie technologies and the Faction modifier, at `gameTimeScale = 1`;
  - the largest human army (about 520 units, about half of them civilians and carriers) cost about 1.6 h of its empire's production;
  - the second one (about 245 units) cost about 2.2 h;
  - the best city has full plastic and mushroom warehouses (18.4 M mushroom, about 57 h of its mushroom production).

| City (anonymised) | Producer levels (recycling / farm) | Plastic /h | Mushroom /h | Mushroom stock |
| --- | --- | --- | --- | --- |
| Human, 9 days | 19 / 19 | ≈ 214,000 | ≈ 321,000 | 18.4 M (full) |
| Human, 10 days | 13 / 13 | ≈ 76,000 | ≈ 93,000 | 7.3 M |
| Human, 3 days | 5 / 4 | ≈ 21,000 | ≈ 18,000 | 96,000 |
| System, 10 days | 17 / 16 | ≈ 117,000 | ≈ 119,000 | 15.7 M |
| System, 10 days | 12 / 11 | ≈ 56,000 | ≈ 54,000 | 9.9 M |

What changes:

1. **Upkeep.** Every unit consumes mushroom every game hour: **1 % of its resource value** (034's `plastic + mushroom + 5 × plasma`) per game hour. A Légionnaire costs 25 mushroom per game hour.
2. **Cities feed the army.** A Player's cities pay the upkeep of all their troops, wherever the troops are, in proportion to each city's mushroom production. The HUD shows net mushroom production and the line « Entretien des troupes : −X/h ».
3. **Shortage and desertion.** When every city's mushroom stock is empty and production does not cover the upkeep, the Player is in **Shortage**. After 6 game hours of Shortage, stationed units **desert** at a slow, announced pace: `4 % × (1 − coverage)` per game hour. Desertion stops as soon as production feeds the army. Warnings come 12 h ahead, so a wipe is never a surprise.
4. **Reductions.**
   - A new city building, the **Réfectoire**, lowers the upkeep of troops stationed in its city.
   - Two Économie technologies: **Rationnement** lowers the upkeep of every troop, and **Vivres de campagne** lowers it outside cities.
5. **Démobiliser.** A Player may disband units of a garrison on purpose, with no refund, rather than wait for desertion.
6. **Rollout.** Upkeep is shown for 72 real hours before it is charged, a Letter from the game explains it, and System-controlled Players pay like humans.

**Depends on**:
- [006](../006-city-lifecycle-gathering/spec.md) (gathering, delta writes);
- [007](../007-buildings-upgrade-queue/spec.md), [008](../008-technology-research/spec.md) and [027](../027-military-economy-technologies/spec.md) (buildings, technologies, Économie branch);
- [009](../009-troops-stationary/spec.md) and [010](../010-troop-movement-combat/spec.md) (troops, garrisons, movements);
- [014](../014-requirements-pricing/spec.md) (costs and requirements);
- [033](../033-alliances/spec.md) (Reinforcements);
- [034](../034-rankings/spec.md) (resource value);
- [035](../035-faction-exchange/spec.md) (reserved carriers);
- [053](../053-world-events/spec.md) (Hordes, storms);
- [057](../057-game-shell/spec.md) (HUD, radio);
- [058](../058-smarter-ai-players/spec.md) (AI);
- [061](../061-resource-routes/spec.md) (Assigned carriers);
- [063](../063-bug-reports/spec.md) (Letters from the game);
- [068](../068-halt-and-interception/spec.md) (Field posts);
- [070](../070-occupation/spec.md) (Occupation garrisons);
- [072](../072-performance-and-quality/spec.md) (light pulses);
- [074](../074-city-extension/spec.md) (Building level cap).

## Decisions (locked)

| Topic | Decision |
| --- | --- |
| Resource | **Mushroom only** (« vivres »). Troops eat. It is a resource every Player produces from day one, it is half of every unit's cost, and it gives one clear lever: farms, Agronomie, outposts, the exchange. Plasma and water are far too scarce (≈ 870 plasma/h and ≈ 270 water/h at the best city); plastic would make upkeep abstract. |
| Rate | `upkeep per game hour = 1 % × resource value of the unit` (034 value), before reductions. The full table is in §1.2. |
| Who pays | The Player's **cities**, all together, each in proportion to its gross mushroom production. Outposts never pay: their production is far away and must be hauled. |
| Where troops are | Every troop pays the same base rate wherever it is: in a garrison, a Reinforcement, an outpost, a Field post, a movement, an Occupation garrison or a battle. Position only decides which reduction applies (Réfectoire in a city, Vivres de campagne elsewhere). |
| Not troops | Defenses, the Milice, troops in a recruitment queue and Horde troops pay nothing. |
| Charging | A new `troop.upkeep` job, every game minute, debits the cities' mushroom stocks with a delta write. The gathering pulse of 006 is not changed. |
| Display | The city read gains its upkeep share. The HUD's mushroom rate becomes net (production − share) and the resource panel adds « Entretien des troupes ». |
| Shortage | Unpaid upkeep (every city stock at 0) starts a Shortage: an ALERTE, then 6 game hours of grace, then Desertion of `4 % × (1 − coverage)` of stationed units per game hour. No combat or production malus. |
| Reductions | Réfectoire (city building, inside the Building level cap): upkeep ÷ `(1 + 0.08 × level)` for troops stationed in its city. Rationnement: ÷ `(1 + 0.05 × level)` for every troop. Vivres de campagne: ÷ `(1 + 0.05 × level)` for troops outside cities. They multiply together. |
| Démobiliser | Disband free units of an own city or outpost garrison, with no refund. |
| Rollout | Displayed but not charged for 72 real hours after the deploy, and for the first 72 h of every new Player. A Letter from the game at the deploy. |
| AI | System-controlled Players pay. Their deficits include upkeep, and their army goal stops where upkeep would pass 50 % of their cities' mushroom production. |

## Vocabulary (to add to `CONTEXT.md` on implementation)

| Term | Meaning | Avoid |
| --- | --- | --- |
| Upkeep (FR « entretien ») | The mushroom a Player's troops consume per game hour: 1 % of each unit's resource value, less reductions. The Player's cities pay it in proportion to their mushroom production. | maintenance, wages, salary, food cost |
| Upkeep share (FR « part d'entretien ») | The part of the Player's Upkeep one city pays, shown as « Entretien des troupes : −X/h » next to that city's mushroom production. | city upkeep, local cost |
| En ville / En campagne | The two upkeep positions of a troop. « En ville »: stationed in a city, in its owner's garrison or as an allied Reinforcement; the Réfectoire applies. « En campagne »: everywhere else (outposts, Field posts, movements, Occupation garrisons); Vivres de campagne applies. | garrison (alone: the host's own troops), field (alone: a field post or field battle) |
| Coverage (FR « couverture ») | The share of the Upkeep owed over a game hour that the cities actually paid, 0 to 1. Below 1 only in Shortage. | ratio, supply level |
| Shortage (FR « pénurie de vivres ») | The state of a Player whose cities cannot pay the whole Upkeep: every city mushroom stock is empty and production does not cover it. It ends after a fully paid game hour. | famine, starvation, debt |
| Desertion (FR « désertion ») | The loss of stationed units after 6 game hours of Shortage: `4 % × (1 − coverage)` of them per game hour, never from movements under way. Not a battle loss. | attrition (that is Sabotage), starvation deaths, disband |
| Démobiliser | Disbanding units of an own garrison on purpose, with no refund. | dismiss, delete, release, kill |
| Réfectoire (`refectory`) | The city building that lowers the Upkeep of troops stationed in its city, including allied Reinforcements. | canteen, mess hall, barracks (« Caserne d'élite » is a guild building) |
| Rationnement (`rationing`) | The Économie technology that lowers the Upkeep of every troop of the Player. | |
| Vivres de campagne (`field_rations`) | The Économie technology that lowers the Upkeep of the Player's troops En campagne. | |

## 1. Upkeep

### 1.1 Rule

For each troop stack of a Player:

```
stack_upkeep_per_game_hour = count × TROOP_UPKEEP[code] / rationing_divisor / position_divisor
rationing_divisor = 1 + 0.05 × rationing_level            (the stack owner's Rationnement)
position_divisor  = 1 + 0.08 × refectory_level            En ville: the Réfectoire of the city it stands in
                  = 1 + 0.05 × field_rations_level        En campagne: the stack owner's Vivres de campagne
```

`player_upkeep_per_game_hour` is the sum over all the Player's stacks. Per real hour it is `× gameTimeScale`, like production (`BuildingService.getEarningsBySecond` multiplies by `gameTimeScale`), so the share of production it takes does not depend on the time scale.

**Position of a stack** (`core/troop/upkeep.ts`, `upkeepPosition`):

| Where the stack is | Position | Réfectoire level used |
| --- | --- | --- |
| On the cell of a city the stack owner owns, not occupied | En ville | That city's |
| On the cell of an ally's city (a Reinforcement, 033) | En ville | The host city's: the host feeds its guests |
| On the cell of a city the stack owner occupies (Occupation garrison, 070) | En campagne | — (the Réfectoire never works for the Occupier) |
| On an own outpost's cell (temporary or permanent), or an occupied outpost | En campagne | — (outposts have no buildings) |
| On a Field post (Reconnaissance, Halte, Embuscade, Interception wait, 064/068) | En campagne | — |
| On a movement (any action, return trips included) | En campagne | — |
| In a battle in progress | Where it stands, as above | |

Excluded:
- stacks with `count = 0`;
- troops of a movement with `world_event_id` set: Horde troops (053) live outside every economy;
- units waiting in a recruitment queue: they start paying when they join the garrison;
- defenses and the Milice, which are not troops.

### 1.2 Base rates (`TROOP_UPKEEP`, mushroom per game hour per unit)

Derived as `round(0.01 × (plastic + mushroom + 5 × plasma), 2)` from `troop_costs`. The table is stored as constants so a later rebalance of costs does not move upkeep by accident; a core test checks the rule on today's costs.

| Role | Codes | Unit value | Upkeep /h |
| --- | --- | --- | --- |
| Scout | `explorer`, `seeker`, `ash_emissary`, `drifting_spore`, `sentinel` | 13 | 0.13 |
| Founder | `settler`, `assembler`, `pyre_pilgrim`, `seed_bearer`, `field_engineer` | 30,000 | 300 |
| Carrier | `light_transporter`, `hauler`, `bone_cart`, `mycelial_porter`, `supply_truck` | 2,500 | 25 |
| Cultivator | `farmer`, `harvester`, `spore_acolyte`, `symbiont_grower`, `quartermaster` | 1,500 | 15 |
| Salvager | `recycler`, `reclaimer`, `scrap_lector`, `decomposer`, `scrapper` | 1,500 | 15 |

| Combat unit | Value | Upkeep /h | Combat unit | Value | Upkeep /h |
| --- | --- | --- | --- | --- | --- |
| `legionnaire` | 2,500 | 25 | `penitent_horde` | 2,500 | 25 |
| `interceptor` | 2,750 | 27.5 | `wraith_lancer` | 2,750 | 27.5 |
| `shock_trooper` | 2,500 | 25 | `hemorrhage_cultist` | 2,500 | 25 |
| `assault_behemoth` | 2,500 | 25 | `cinder_titan` | 2,500 | 25 |
| `war_machine` | 2,500 | 25 | `root_warden` | 1,880 | 18.8 |
| `disruptor` | 2,525 | 25.25 | `spore_swarm` | 2,060 | 20.6 |
| `prime_unit` | 2,500 | 25 | `fungal_colossus` | 1,875 | 18.75 |
| `striker_drone` | 2,750 | 27.5 | `toxic_howler` | 1,875 | 18.75 |
| `grenadier` | 3,120 | 31.2 | `dragoon` | 3,440 | 34.4 |
| `siege_tank` | 3,125 | 31.25 | `mobile_mortar` | 3,125 | 31.25 |

| Guild exclusive (056) | Value | Upkeep /h |
| --- | --- | --- |
| `builders.engineer` | 2,000 | 20 |
| `merchants.caravan` | 11,000 | 110 |
| `haulers.megahauler` | 15,500 | 155 |
| `army.elite` | 3,750 | 37.5 |
| `army.breacher` | 4,300 | 43 |
| `diggers.digger` | 1,800 | 18 |
| `shadows.shade` | 200 | 2 |
| `shadows.scavenger` | 4,000 | 40 |

Faction identity follows from the costs. Symbiose units cost 75 % and Ordre du Bastion units 125 % of the reference line, and their upkeep scales the same way. With the Symbiose's +10 % mushroom, a Symbiose city feeds about 1.47 × more units of the same role.

### 1.3 Who pays: the Upkeep share

The Player's cities pay, all of them, every game minute (§2). Let:
- `P_i` be city *i*'s gross mushroom production per game hour (`cityEarningsPerSecond`, storm included, × 3600);
- `ΣP` be the sum over the Player's cities;
- `U` be the Player's Upkeep per game hour.

| Case | City *i* pays per game hour | Shown as |
| --- | --- | --- |
| **Fed**: `U ≤ ΣP` | `share_i = U × P_i / ΣP` | Net mushroom `P_i − share_i ≥ 0`. Every city keeps the same fraction `1 − U / ΣP` of its mushroom. |
| **Deficit**: `U > ΣP` | Its whole production `P_i`, plus a part of the deficit `D = U − ΣP` drawn from its stock in proportion to its stock: `D × S_i / ΣS` | Net mushroom negative. The panel shows « Réserves : 9 h » (`ΣS / D`). |

- Outposts never pay, and their production is untouched. A Player in deficit can haul outpost mushroom to a city (routes, 061) or buy it on the exchange (035).
- A city that is occupied (070) still pays its owner's share from its own stock. The tribute is taken on gross production as today, so upkeep and tribute are independent.
- With a full warehouse, production beyond capacity is lost (006). Upkeep that takes less than production then costs nothing in practice: the next pulses refill the warehouse. This is the same as a net production rate, and it is fair: the Player was not spending that mushroom.

### 1.4 Reading it

`core/troop/upkeep.ts` (pure, no I/O):
- `stackUpkeep`;
- `playerUpkeep(stacks, levels)`: total, `en_ville`, `en_campagne` and the raw total before reductions;
- `upkeepShares(cities, U)`;
- `distributeDebit` (§2.2);
- `desertionLosses` (§3.3).

The reads use the values the last tick stored in `player_upkeep` (§Persistence): `rate_per_hour` and `mushroom_production_per_hour` (`ΣP`). They are at most one game minute old.

## 2. Charging

### 2.1 The `troop.upkeep` job

A pg-boss queue `troop.upkeep` (stately, singleton key `global`), ensured at boot like `route.check`. It reschedules itself every **60 game seconds**: `max(5_000, 60_000 / gameTimeScale)` ms of real time. Each run, at instant `t`:

1. **Positions.** One aggregate query: `troop` grouped by `player_id`, `code` and position (§1.1), joined to the city on the stack's cell, the open occupation of that place, the alliance relation, and the host city's `refectory` level. Horde movements and empty stacks are left out.
2. **Levels.** The Rationnement and Vivres de campagne levels of the Players with troops.
3. **Rates.** `U` per Player (`playerUpkeep`) and `ΣP` (`loadCityProductionInputs` for every city, the 072 loader, then `cityEarningsPerSecond`).
4. **Owed.** For each Player with a `player_upkeep` row (a missing row is created, §Rollout):
   - `owed = U × (t − charged_at) × gameTimeScale / 3_600_000 + carry`;
   - `W = floor(owed)` whole units, `carry = owed − W`;
   - `charged_at = t`.
   - Before `charge_from`, `W` is 0 and the carry stays 0. Only the rates are stored.
5. **Debit.** `distributeDebit` (§2.2) over the Player's city stocks, read once for all Players (`resource_stock.listByCellIds`). The amounts go out in one delta statement (§2.3).
6. **Hour accounting.** `hour_owed += W`, `hour_paid += paid`. Once `t ≥ hour_started_at + 1 game hour`, the hourly evaluation of §3 runs, then the hour resets.
7. **Store.** `rate_per_hour`, `raw_rate_per_hour`, `en_ville_per_hour`, `en_campagne_per_hour` and `mushroom_production_per_hour` go to `player_upkeep`. `upkeep:updated` is emitted only when the status (§3.1) changes or units deserted.

Cost: one grouped query over `troop`, one stock read and one update per minute. That is one twelfth of the gathering pulse's frequency, so it stays within 072's budget. The queue joins the high-frequency retention list (`adapter/job-queue/retention.ts`).

### 2.2 `distributeDebit`

Input: `W` whole units, and the Player's cities with `P_i` and the stock `S_i` read at the tick.

1. **By production.** If `ΣP > 0`, each city's target is `W × P_i / ΣP`, rounded to whole units by largest remainder (ties by city id). It pays `min(target, S_i)`.
2. **By stock.** The rest `R` is drawn from the stocks left (`L_i = S_i − paid_i`) in proportion to `L_i`, by largest remainder, each capped at `L_i`. If `ΣP = 0`, this pass takes everything.
3. **Unpaid.** `unpaid = W − Σ paid`. It is above 0 only when every city's mushroom stock is empty.

In the Fed case pass 1 is enough: a city's target never exceeds what it produced over the minute, so its stock stays where production keeps it.

### 2.3 The delta write

`resource_stock.debitMushroom(debits)` is a new port method in `app/port/repository/resource-stock.ts`. It sends one statement per 5,000 stocks:

```sql
update resource_stock as stock set mushroom = greatest(0, stock.mushroom - debit.amount)
from (values ($1::uuid, $2::integer), …) as debit (id, amount)
where stock.id = debit.id
```

It mirrors 006's « Delta write »: clocks are untouched and a spend committed meanwhile is kept.
- **A command commits after the tick's read.** The `greatest(0, …)` may forgive part of the debit, and it counts as paid. That is in the Player's favour, and rare.
- **A command read the stock before the debit and writes absolute amounts after it.** The minute's debit is lost, also in the Player's favour. This is order (b) of 006.

The gathering pulses (`gatherSettlements`) and `creditGathered` do not change.

## 3. Shortage and Desertion

### 3.1 Status

The status of a Player (`UpkeepStatus`, read by the UI and the AI):

| Status | When | FR label |
| --- | --- | --- |
| `free` | `t < charge_from` | « Entretien offert jusqu'au 12/12 à 18:00 » |
| `fed` | Charged, `U ≤ ΣP`, no Shortage | « Armée nourrie » |
| `deficit` | Charged, `U > ΣP`, stocks not empty | « Réserves : 9 h » |
| `shortage` | Shortage since less than 6 game hours | « Pénurie : désertions dans 4 h » |
| `desertion` | Shortage for 6 game hours or more | « Désertions : −1,3 %/h » |

### 3.2 Shortage

- **Start.** The first tick with `unpaid > 0` starts the Shortage: `shortage_since = t`. The Player gets an ALERTE and an `upkeep` report of kind `shortage`.
- **Hourly evaluation.** At the end of each game hour, `coverage = hour_paid / hour_owed` (1 when nothing was owed).
  - **A fully paid hour** (`hour_owed − hour_paid < 1`) ends the Shortage. `shortage_since` is cleared, the Player gets RAPPORT « Ravitaillement rétabli » and an `upkeep` report of kind `restored`, and the pending desertion summary is sent.
  - **A hungry hour** with `t − shortage_since ≥ 6 game hours` triggers Desertion (§3.3) with that hour's coverage.
- **No other malus.** Production, combat, movement speed and recruitment are unchanged. Recruitment is blocked in practice anyway, because every unit costs mushroom and the stocks are empty.

### 3.3 Desertion

At each hourly evaluation in the `desertion` status:

```
rate     = DESERTION_RATE_PER_HOUR × (1 − coverage)        DESERTION_RATE_PER_HOUR = 4 %
owed     = desertion_carry + rate × stationed_units
deserters = floor(owed); desertion_carry = owed − deserters
```

- **Stationed units**: the Player's stacks on a cell, in every position of §1.1 except movements. That covers own garrisons, Reinforcements, outposts, Field posts and Occupation garrisons.
- **Skipped**: stacks on a cell with a battle in progress, and carriers reserved by an exchange Order (035). They still count in `stationed_units`, but they are never picked. What cannot be taken stays in the carry.
- **Spread**: `deserters` are split across the eligible stacks in proportion to their counts, by largest remainder. Ties go to the higher `TROOP_UPKEEP`, then to the code. The result is deterministic and the same for every Player.
- **Pace**: since `coverage ≈ ΣP / U` once the stocks are empty, the units lost per hour are `4 % × (N − N*)`. `N*` is the army the production feeds. The excess over what production feeds therefore halves about every **17 game hours**, and Desertion never takes more than 4 % of stationed units per game hour, even with no production at all.
- **Consequences**, using the existing paths:
  - a stack at 0 is deleted;
  - a Field post with no unit left disappears, and its cargo is left as Wreckage on its cell (048, the Encounter path of 068);
  - an Occupation garrison with no combat unit left ends the Occupation (`abandoned`, 070 §3.2);
  - Assigned carriers lost this way are reconciled by the next `route.check` (061 « carriers reconciled against what is available »).
- **What it does not touch**: deserters are not battle losses. They are not counted in `units_lost` (052, 054), they credit nobody's military value (034), and they leave no Wreckage, except a Field post's cargo as above.

### 3.4 Démobiliser

`POST /troop/disband` removes `count` units of `code` from an own city or own outpost garrison.
- **No refund.** A refund would turn recruitment into a resource converter.
- **Free units only**: units not reserved by an Order (035) and not Assigned to a Route (061). The Player frees Assigned carriers by editing the route first.
- **Refused** during a battle on that cell, and on an occupied place.
- **Not losses**: disbanded units are not counted as losses anywhere.

It is the Player's immediate lever: a Player in Shortage cannot build a Réfectoire, because the stocks are empty.

## 4. Reductions

### 4.1 Réfectoire (`refectory`)

| Item | Value |
| --- | --- |
| Effect | Troops En ville in this city, the owner's garrison and allied Reinforcements alike: upkeep ÷ `(1 + 0.08 × level)` |
| Examples | Level 5 −28.6 %, level 10 −44.4 %, level 15 −54.5 %, level 20 −61.5 % |
| Building level cap (074) | **Inside the cap.** It competes with producers and warehouses for the city's 150 + 50 × Agrandissement levels, and that trade-off is the point of the cap. |
| Maximum level | None, like other buildings. The divisor form never reaches zero. |
| Energy | None |
| Requirement | `command_center` 1 and `mushroom_farm` 5 |
| Cost (`base` / `multiplier`) | Plastic 1,500 / 1.6, mushroom 2,500 / 1.6, no plasma; duration 60 s / 1.6. It is reduced by Architecture and guild discounts like every building, and Surélévation applies. |
| Family (043) | « Militaire » |
| Value (034) | Counts in the building value at its cumulative cost, like every building |

| Level | Plastic | Mushroom | Duration (game time, before Architecture) | Upkeep En ville |
| --- | --- | --- | --- | --- |
| 1 | 1,500 | 2,500 | 1 min | −7.4 % |
| 5 | 9,831 | 16,385 | 6 min 33 s | −28.6 % |
| 10 | 103,080 | 171,799 | 1 h 9 min | −44.4 % |
| 15 | 1,080,864 | 1,801,440 | 12 h 1 min | −54.5 % |
| 20 | 11,333,680 | 18,889,466 | 125 h 56 min | −61.5 % |

### 4.2 Technologies (Économie branch, plastic and mushroom only, as 027 rules)

| Code | FR name | Effect | Requirement | Cost (`base` / `multiplier`) |
| --- | --- | --- | --- | --- |
| `rationing` | « Rationnement » | Every troop of the Player: upkeep ÷ `(1 + 0.05 × level)` | `research_lab` 4, `command_center` 1 | Plastic 4,000 / 1.6, mushroom 6,000 / 1.6; duration 120 s / 2 |
| `field_rations` | « Vivres de campagne » | The Player's troops En campagne: upkeep ÷ `(1 + 0.05 × level)` | `research_lab` 5, `rationing` 2 | Plastic 6,000 / 1.7, mushroom 6,000 / 1.7; duration 150 s / 2 |

| Level | Rationnement cost (pl. / mu. / duration) | Vivres de campagne cost | Reduction (each) |
| --- | --- | --- | --- |
| 1 | 4,000 / 6,000 / 2 min | 6,000 / 6,000 / 2 min 30 s | −4.8 % |
| 5 | 26,215 / 39,322 / 32 min | 50,113 / 50,113 / 40 min | −20 % |
| 10 | 274,878 / 412,317 / 17 h 4 min | 711,528 / 711,528 / 21 h 20 min | −33.3 % |
| 20 | — | — | −50 % |

Durations are game time before the research lab reduction (`0.9^lab level`). There is no level cap: exponential costs are the brake, as for 027.

**Stacking.** A Légionnaire En ville with Rationnement 10 in a city with Réfectoire 15 pays `25 / 1.5 / 2.2 = 7.6`/h (−70 %). The same unit En campagne with Vivres de campagne 10 pays `25 / 1.5 / 1.5 = 11.1`/h (−56 %). A defending army is cheaper to keep than one on campaign.

## 5. Balance

### 5.1 Targets

- **Share.** An army worth **one day of its empire's production** costs, before reductions, **about 40–50 % of its cities' mushroom production**, that is about 24 % of plastic + mushroom. Mushroom is 46–60 % of the measured cities' production.
- **Plateau.** Upkeep is linear in army size and only cities pay, so production sets a hard ceiling: `N* = ΣP / unit upkeep`. Before reductions it is an army worth about **50–60 h of production**; with mid-game reductions it is 2 to 3 times that.
- **A Player can go over it, but only for a while**: on stock, by hauling outpost mushroom in, or by buying on the exchange.
- **Today's armies** (1.6–2.2 h of production) would cost 3–5 % of mushroom production, and the System-controlled ones 5–10 %. Nobody starts in deficit.

### 5.2 Worked examples

**A. A mid city, one-city Player.** Ville (12, 40), farms and recycling at level 13: ≈ 93,000 mushroom/h and ≈ 76,000 plastic/h.

| Army | Upkeep /h | Share of mushroom |
| --- | --- | --- |
| 600 Légionnaires, 50 carriers, 20 scouts in the city, 10 cultivators in outposts, no reduction | 15,000 + 1,250 + 2.6 + 150 = **16,403** | **17.6 %** (army worth ≈ 9.7 h of production) |
| Same, Rationnement 3, Réfectoire 5 | 16,252.6 / (1.15 × 1.4) + 150 / 1.15 = **10,225** | **11.0 %** |
| Plateau, no reduction | 93,000 / 25 = **3,720 Légionnaires** | 100 % |
| Plateau, Rationnement 3, Réfectoire 5, all En ville | 93,000 / 15.53 = **5,989 Légionnaires** | 100 % |

**B. The best city at war.** Ville (40, 18), Ordre du Bastion, levels 19 / 19: ≈ 321,000 mushroom/h and ≈ 214,000 plastic/h. 4,000 Grenadiers, worth 12.5 M (≈ 23 h of production): 2,500 on campaign and 1,500 at home. Rationnement 8, Réfectoire 12, Vivres de campagne 4.

| Case | Upkeep /h | Share of mushroom |
| --- | --- | --- |
| No reduction | 4,000 × 31.2 = **124,800** | **38.9 %** |
| With reductions | 46,800 / (1.4 × 1.96) + 78,000 / (1.4 × 1.2) = 17,055 + 46,429 = **63,484** | **19.8 %** |
| Plateau, no reduction | 321,000 / 31.2 = **10,288 Grenadiers** | 100 % |
| Plateau with these reductions | all at home **28,231**, all on campaign **17,285** | 100 % |

Recruiting 10,288 Grenadiers in one city takes about 211 game hours at today's cloning factory 5 (74 s each), so the plateau binds after days of continuous recruitment, not hours.

**C. A deficit, step by step.** One city producing 50,000 mushroom/h with 300,000 in stock. 3,000 Légionnaires, all stationed, no reduction: `U` = 75,000/h, `D` = 25,000/h, `N*` = 2,000.

| Game time | What happens |
| --- | --- |
| 0 h | Reserves 300,000 / 25,000 = 12 h: ALERTE « Vivres : vos réserves de champignons tiendront encore 12 h ». |
| 12 h | Stock empty, first unpaid tick: Shortage starts. ALERTE « Pénurie de vivres … premières désertions dans 6 h ». |
| 18 h | First hungry hour with 6 h of Shortage behind it: coverage 50/75 = 0.667, rate 1.33 %, **40 units** desert. ALERTE « Désertions : 40 unités ont quitté vos rangs faute de vivres ». |
| 18 h + 17 h | About 2,500 units left: the excess has halved. Reports every 6 game hours sum the desertions. |
| any time | Démobiliser 1,000 units: the next fully paid hour ends the Shortage (« Ravitaillement rétabli »). |

**D. A newcomer.** Ville (7, 63), 3 days old, farm level 4: ≈ 18,000 mushroom/h. A starter army of 50 Légionnaires and 5 carriers costs 1,375/h, 7.6 %. The plateau is 720 Légionnaires.

## 6. AI and system players (058)

| Rule | Change |
| --- | --- |
| Paying | System-controlled Players pay exactly as humans do, through the same job. They get no reports and no radio. |
| Deficits (`core/player/system/goal/deficit.ts`) | The hourly mushroom need adds `rate_per_hour` from `player_upkeep`. Production in `computeDeficits` stays gross. |
| Army goal (`goal/army.ts`, `pacing.ts`) | Target = `min(pacing target, affordable)`. `affordable` is the army whose upkeep would reach `AI_UPKEEP_SHARE_MAX` = 50 % of the empire's city mushroom production. A recruit step that would cross it is skipped with the reason « entretien ». |
| Réfectoire | An economy step in the city holding the largest garrison, when upkeep is above 20 % of mushroom production. Its weight follows that share, like a producer under deficit. |
| Rationnement | Added to the AI research order after Agronomie 5, when upkeep is above 15 % of mushroom production. Vivres de campagne is left out of the AI order for this slice. |
| Status `deficit` or worse | No recruitment. In `shortage`, the AI disbands its combat units with the lowest power per upkeep first, down to 90 % of `affordable`. |
| Hordes (053) | Unchanged: Horde troops pay nothing. Harrow's own army pays. |
| Admin view (021) | The AI state shows upkeep, share, status and the `affordable` army power. |

The pacing reference reads the top human army. Humans now plateau too, so the AI's targets follow.

## 7. Reports, events and radio

| Report (`ReportType.UPKEEP = 'upkeep'`, table `report_upkeep`) | When | Content |
| --- | --- | --- |
| `low_reserves` « Réserves de vivres basses » | The first tick in deficit where `ΣS / D ≤ 12` game hours. Once per episode; re-armed after a fully Fed game hour or reserves above 24 h. | Upkeep, production, deficit per hour, hours left, levers (« Démobiliser », Réfectoire, Rationnement, exchange). |
| `shortage` « Pénurie de vivres » | Shortage start | Same figures, and the time of the first possible desertion. |
| `desertion` « Désertions » | The first desertion of a Shortage, then one summary every 6 game hours while it lasts, and a last one when it ends | Units lost per code and per place (`CoordinatesLink`), coverage per hour, forecast. |
| `restored` « Ravitaillement rétabli » | Shortage end | Duration of the Shortage, total deserted. |

| WebSocket event | To | Payload |
| --- | --- | --- |
| `upkeep:updated` | The Player | `status`, `rate_per_hour`, `share`, `deserted` (units this tick, 0 otherwise). The web invalidates the upkeep, city and troop queries. |

Radio (`modules/troop/ws-listener.ts`). Real Players only; System-controlled Players get none of these.

| Channel | When | Copy |
| --- | --- | --- |
| INFO | First charged tick | « Entretien des troupes : vos villes nourrissent désormais l'armée (−12 k champignons/h). » |
| ALERTE | `low_reserves` | « Vivres : vos réserves de champignons tiendront encore 12 h. » |
| ALERTE | `shortage` | « Pénurie de vivres : l'entretien n'est plus payé. Premières désertions dans 6 h. » |
| ALERTE | First desertion of a Shortage | « Désertions : 40 unités ont quitté vos rangs faute de vivres. » |
| RAPPORT | `restored` | « Ravitaillement rétabli : vos troupes sont de nouveau nourries. » |

Every message opens the « Entretien de l'armée » card of the troop page.

## 8. HTTP and API client

| Route | Change |
| --- | --- |
| `GET /troop/upkeep` (new) | Returns `UpkeepView` (`core/troop/view.ts`, re-exported by the API client), detailed after this table. |
| `POST /troop/disband` (new) | Body `{ location: { kind: 'city' \| 'outpost', id }, code, count }`. Errors: `troop:not-enough-troops` (more than the free units), `troop:not-owner`, `troop:disband-not-allowed` (battle in progress, occupied place; `detail` gives the reason). |
| `GET /city/:city_id` | Gains `upkeep: { mushroom_per_second: number, charged: boolean }`: the city's share (§1.3) per real second. `earnings_per_second` stays **gross**, because every other reader of it (rewards based on production, tribute, AI, world events, admin stats) must not change. |
| Troop catalogue of a city (recruitment list) | Each code gains `upkeep_per_hour`: the effective rate if recruited there, with the owner's Rationnement and that city's Réfectoire. |
| `GET /troop/movement/estimate` | Gains `upkeep_per_hour` for the selected units En campagne, and `upkeep_per_hour_en_ville` for comparison. |
| Constants | `TROOP_UPKEEP` and the reduction constants in `core/troop/constant/upkeep.ts`, shared with the web through `@server-core/troop/constant/upkeep` (relative imports only). |

`UpkeepView`:
- `status` (§3.1), `charge_from`;
- `rate_per_hour`, `raw_rate_per_hour`;
- `en_ville_per_hour`, `en_campagne_per_hour`;
- `mushroom_production_per_hour`, `share` (`U / ΣP`);
- `reserves_hours` (null unless in deficit);
- `shortage_since`, `desertion_from`, `desertion_rate_per_hour`;
- `reductions: { rationing_level, field_rations_level }`;
- `cities: [{ city_id, name, coordinates, share_per_hour, refectory_level }]`.

## 9. Web UI

| Place | Change |
| --- | --- |
| HUD mushroom counter (`ui/shell/hud-resources.tsx`) | The counter ticks at `earnings.mushroom − upkeep.mushroom_per_second` once `charged`. The tooltip reads « Champignon : … · +52 k/h (production +93 k/h, entretien −41 k/h) ». `tickedStock` lowers a full store when the net rate is negative; today a full store never moves. The rate is red when net < 0 (already the case). |
| HUD badge | During `deficit`, `shortage` and `desertion`, a badge next to the world event and guild badges: « Réserves 9 h », « Pénurie », « Désertions ». It links to the troop page's upkeep card. |
| Resource panel (`ui/header/resources/panel.tsx`) | Production section: under Champignon, a line « Entretien des troupes −41 k/h (part de cette ville) » and the net. Footer line « Entretien de l'armée : −41 k/h au total · 44 % de la production de champignons de vos villes ». In `free`: « Entretien des troupes −41 k/h, prélevé à partir du 12/12 à 18:00 », and the net is not applied. |
| City dashboard production card (`modules/location/dashboard/production-card.tsx`, `ui/production-breakdown-table.tsx`) | The same « Entretien des troupes » row under mushroom. |
| Troop page (`modules/troop/page.tsx`) | A card « Entretien de l'armée »: total per hour and share, « En ville » / « En campagne » split, reductions with their levels, per-city shares, the status line (§3.1), and the levers (links to the Réfectoire, Rationnement, Vivres de campagne, the Bourse). Each garrison stack gets « Démobiliser » (`ConfirmButton`, count input, « Ces unités seront perdues sans remboursement. »). |
| Recruitment cards | « Entretien : 25/h par unité », and the batch total in the form: « +2 500 champignons/h d'entretien ». |
| Send wizard summary (045) | « Entretien en campagne : 1 900/h (en ville : 1 050/h) ». |
| Building catalogue and details | Réfectoire card in « Militaire ». Effect line « Entretien des troupes en ville ici : −44 % (niv. 10) → −47 % (niv. 11) ». Name, short French description (a hall where the garrison eats from the city's stores), image (placeholder art acceptable for the first push). |
| Technology list and details | Both technologies in the Économie branch (`technology/branch.ts`). Effect lines « Entretien de toutes les troupes : −9 % (niv. 2) → −13 % (niv. 3) » and « Entretien des troupes en campagne : … ». |
| Reports | Detail components for the four `upkeep` kinds, using `CoordinatesLink`, `ResourceAmount`, `GameTime`. |
| Guard tests | The new copy and components pass `consistency-guard`, `a11y-guard`, `a11y` and `palette-contrast`. The new screens stay in lazy chunks (072 budget). |

## 10. Constants

| Constant | Value |
| --- | --- |
| `TROOP_UPKEEP` (`core/troop/constant/upkeep.ts`) | §1.2 table, mushroom per game hour per unit |
| `TROOP_UPKEEP_RATE` (documentation and test of the table) | 0.01 per game hour of the 034 resource value |
| `REFECTORY_UPKEEP_BONUS_PER_LEVEL` | 0.08 |
| `RATIONING_UPKEEP_BONUS_PER_LEVEL` | 0.05 |
| `FIELD_RATIONS_UPKEEP_BONUS_PER_LEVEL` | 0.05 |
| `UPKEEP_TICK_GAME_MS` | 60,000 (real: `max(5_000, 60_000 / gameTimeScale)`) |
| `UPKEEP_LOW_RESERVES_HOURS` / re-arm | 12 / 24 game hours |
| `UPKEEP_SHORTAGE_GRACE_HOURS` | 6 game hours |
| `DESERTION_RATE_PER_HOUR` | 0.04 × (1 − coverage) |
| `DESERTION_REPORT_EVERY_HOURS` | 6 game hours |
| `UPKEEP_FREE_PERIOD_MS` | 72 h of real time (rollout and every new Player) |
| `AI_UPKEEP_SHARE_MAX` | 0.5 |
| `building_costs[refectory]` | plastic `{ 1500, 1.6 }`, mushroom `{ 2500, 1.6 }`, duration `{ 60, 1.6 }` |
| `technology_costs[rationing]` | plastic `{ 4000, 1.6 }`, mushroom `{ 6000, 1.6 }`, duration `{ 120, 2 }` |
| `technology_costs[field_rations]` | plastic `{ 6000, 1.7 }`, mushroom `{ 6000, 1.7 }`, duration `{ 150, 2 }` |
| Requirements | Réfectoire: `command_center` 1, `mushroom_farm` 5. Rationnement: `research_lab` 4, `command_center` 1. Vivres de campagne: `research_lab` 5, `rationing` 2. |

## 11. Persistence and migration

- **Migration**: `00046_troop_upkeep` (077 ships before 076, which takes `00047`). It must not import app code.
  - **New table `player_upkeep`**, one row per Player, `player_id` primary key referencing `player` on delete cascade:
    - `charge_from` and `charged_at` timestamptz;
    - `carry` double;
    - `rate_per_hour`, `raw_rate_per_hour`, `en_ville_per_hour`, `en_campagne_per_hour` and `mushroom_production_per_hour` double, default 0;
    - `hour_started_at` timestamptz, `hour_owed` and `hour_paid` double;
    - `shortage_since` timestamptz null;
    - `low_reserves_warned` boolean;
    - `desertion_carry` double;
    - `desertion_pending_json` jsonb, default `{}`;
    - `desertion_reported_at` timestamptz null.
  - **`up`**:
    - inserts one row per existing Player with `charge_from = now() + interval '72 hours'` and `charged_at = hour_started_at = now()`;
    - inserts a level-0 `refectory` building row for every city that has none (like `00045` did for `city_extension`);
    - inserts level-0 `rationing` and `field_rations` technology rows for every Player who lacks them (like `00031`);
    - creates `report_upkeep (report_id, metadata_json)` after the other report tables.
  - **`down`**:
    - drops `report_upkeep` and the `report` rows of type `upkeep`;
    - deletes the `refectory` building and queue rows;
    - deletes the two technologies' rows and research queue rows;
    - drops `player_upkeep`.
  - **Test** up, down, up on a scratch copy of the local database (`createdb -T`), then drop it.
- **New Players.** The tick creates a missing row with `charge_from = now + 72 h`, for a signup or a System-controlled Player. Signup does not change. `BuildingService.init` and the technology init already create one row per code.
- **Boot data step** `troop_upkeep_letter`, once through `data_backfill`: a Letter from the game (063) to every human Player. Subject « Nouveauté : l'entretien des troupes ». The body says that troops will eat mushroom from the date of `charge_from`, gives the Player's own current upkeep and share, and lists the levers (Réfectoire, Rationnement, Vivres de campagne, Démobiliser).
- **Back up** the production database before deploying the migration (`ship-slice`).

**Existing data**:
- **Armies.** Every army stays as it is. During the 72 h the HUD and the troop page show the upkeep that will be charged. Measured today, every Player would be `fed`, at 3–10 % of mushroom production.
- **In flight.** Movements, Field posts, Occupations and battles are untouched. They simply start to count in the upkeep at the first tick.
- **Queues.** Recruitment queues are unchanged: units pay once they join a garrison.
- **System-controlled Players.** Same 72 h, then they pay. Their armies are within 5–10 % of mushroom production.

## 12. Objectives

- **No change.** The Guide and Task conditions ask for at most 10 combat units (`troops_owned:combat` 10), 3 scouts or 2 carriers; their upkeep is negligible.
- **Counters.** Desertion and Démobiliser do not decrease Counters (they never decrease) and are not counted in `units_lost`.
- **Buildings and research.** The Réfectoire and the two technologies count in `buildings_finished` and `research_finished` like any other.

## Testing

| Area | Cases |
| --- | --- |
| Core `upkeep.ts` | `TROOP_UPKEEP` equals `round(1 % × value, 2)` for every code of today's `troop_costs`. Divisors for Réfectoire, Rationnement and Vivres de campagne at levels 0, 1, 10, 20. Every position of the §1.1 table, including Reinforcement (host Réfectoire), Occupation garrison (none) and Horde exclusion. Shares in the Fed and deficit cases; `ΣP = 0`. `distributeDebit`: by production, overflow by stock, largest remainder, unpaid only when every stock is empty. `desertionLosses`: rate × (1 − coverage), carry, spread by count with ties, reserved carriers and battle cells skipped, never above 4 % per hour. |
| Job `troop.upkeep` | Owed from elapsed time × `gameTimeScale` with carry. Nothing charged before `charge_from`. Hour accounting and the evaluation boundary. Shortage start, `low_reserves` once per episode and re-armed, grace 6 h, first desertion, 6-hourly summary, end on a fully paid hour. Missing rows created. Rates stored. No report or radio for System-controlled Players. |
| Delta write | `debitMushroom` compiled SQL and batches. A spend committed between the read and the write is kept, and a stock never goes below 0 (integration, like 006's pulse test). |
| Desertion paths | A Field post emptied leaves its cargo as Wreckage. An Occupation garrison without combat units ends `abandoned`. Assigned carriers are reconciled by `route.check`. A stack at 0 is deleted. |
| Disband | Free units only (Order reservation, route assignment), refused during a battle and on an occupied place, no refund, not counted as losses. |
| Reads | `GET /city/:id` `upkeep` share, with `earnings_per_second` unchanged. `GET /troop/upkeep` in every status. Recruitment `upkeep_per_hour` with the city's Réfectoire. Movement estimate upkeep. |
| Buildings and technologies | Costs of levels 1, 5, 10 and 20 match §4. Requirements. The Réfectoire counts in `building_levels_used` and is refused at a full cap. |
| AI | Deficit includes upkeep. The army goal stops at `affordable` with the reason « entretien ». The Réfectoire step and Rationnement order follow the thresholds. Disband in `shortage`. The 058 headless simulation over 7 game days has no AI in Shortage and no tick error. |
| Migration | Up, down, up on a scratch copy: one `player_upkeep` row per Player with `charge_from` 72 h ahead, one `refectory` row per city, technology rows per Player, `report_upkeep`. `down` removes them all. |
| Web | The HUD net rate and tooltip. `tickedStock` lowers a full store when the net rate is negative. The panel lines in `free` and charged. The status badge. The upkeep card. The disband confirmation. Recruitment and send-wizard lines. Report details. Radio copy from the ws listener. The guard tests stay green. |

## Out of scope

- **A combat, speed or production malus** for hungry troops. Desertion is the only consequence.
- **Other upkeep resources**, such as plasma for machines or water.
- **Outposts paying**, or a Réfectoire-like effect at outposts.
- **Spy reports** showing a target's upkeep or Shortage (030).
- **A refund** on Démobiliser.
- **Vivres de campagne in the AI** research order.
- **Upkeep for defenses.**

## Updates to other specs

| Spec | Change |
| --- | --- |
| [006](../006-city-lifecycle-gathering/spec.md) | A section « Troop upkeep (slice 077) »: the gathering pulse is unchanged. `troop.upkeep` debits city mushroom with `resource_stock.debitMushroom` (delta, never below 0). The city read adds the upkeep share and `earnings_per_second` stays gross. |
| [007](../007-buildings-upgrade-queue/spec.md) | New building `refectory`, inside the cap. |
| [008](../008-technology-research/spec.md), [027](../027-military-economy-technologies/spec.md) | Two Économie technologies, `rationing` and `field_rations`. The catalogue grows to 21 codes including guild exclusives. |
| [009](../009-troops-stationary/spec.md) | Troops pay Upkeep, and the garrison can be disbanded (« Démobiliser »). |
| [014](../014-requirements-pricing/spec.md) | The costs and requirements of §10. |
| [033](../033-alliances/spec.md) | Reinforcements are paid by their owner, with the host city's Réfectoire. |
| [035](../035-faction-exchange/spec.md) | Carriers reserved by an Order are never picked by Desertion or Démobiliser. |
| [053](../053-world-events/spec.md) | Horde troops pay no upkeep. A storm lowers a city's mushroom production, and so its coverage. |
| [057](../057-game-shell/spec.md) | The HUD mushroom rate is net of the upkeep share, a status badge, and the radio lines of §7. |
| [058](../058-smarter-ai-players/spec.md) | Deficit, army goal, Réfectoire, Rationnement and disband rules of §6. |
| [061](../061-resource-routes/spec.md) | Assigned carriers lost to Desertion are reconciled like losses. |
| [068](../068-halt-and-interception/spec.md) | Field posts are En campagne, and a post emptied by Desertion leaves its cargo as Wreckage. |
| [070](../070-occupation/spec.md) | Occupation garrisons are En campagne, never helped by the occupied city's Réfectoire. Desertion can end an Occupation like Sabotage. An occupied city still pays its owner's share. |
| [072](../072-performance-and-quality/spec.md) | `troop.upkeep` joins the high-frequency queues. |
| [074](../074-city-extension/spec.md) | The Réfectoire is inside the Building level cap. |

## Files (expected)

- **Server, core:**
  - `core/troop/constant/upkeep.ts`, `core/troop/upkeep.ts`, `core/troop/view.ts` (`UpkeepView`), `core/troop/error.ts`;
  - `core/building/constant/{code,order}.ts`, `core/technology/constant/{code,order,bonus}.ts`;
  - `core/pricing/constant/{building,technology}.ts`, `core/requirement/constant/{building,technology}.ts`;
  - `core/communication/value/report-type.ts`;
  - `core/player/system/goal/{deficit,army,economy,pacing}.ts`, `core/player/system/constants.ts`.
- **Server, app:**
  - `app/command/troop/{upkeep-tick,disband}.ts`, `app/query/troop/upkeep.ts`;
  - `app/query/city/get.ts`, the troop catalogue and movement estimate queries;
  - `app/port/repository/{resource-stock,player-upkeep}.ts` and their neutral doubles;
  - `app/scheduling/intervals.ts`;
  - the boot data step `troop_upkeep_letter`.
- **Server, adapter:**
  - `adapter/job-queue/troop/upkeep.ts`, `register-workers.ts`, `job-queue.ts`, `retention.ts`;
  - `adapter/database/repository/{resource-stock,player-upkeep,report}.ts`;
  - migration `000NN_troop_upkeep.ts`, `types.ts`.
- **Server, web:** the two new handlers and `router.ts`, `ws.ts` (`upkeep:updated`), `known-error-codes.ts`.
- **API client:** `UpkeepView`, `client.troop.upkeep()`, `client.troop.disband()`, the new codes.
- **Web:**
  - `ui/shell/hud-resources.tsx`, `ui/header/resources/panel.tsx`, `ui/production-breakdown-table.tsx`;
  - `modules/location/dashboard/production-card.tsx`;
  - `modules/troop/{page,upkeep-card,translations,ws-listener,hooks}`;
  - `modules/building/{family,translations,image}.ts`, `modules/technology/{branch,translations,image}.ts`;
  - the send wizard summary, and the report details.
- **Specs and tests** for each, and the specs of the « Updates to other specs » table.

## Numbers confirmed on review

1. **Resource: mushroom only.** Alternatives are plastic and mushroom in proportion to each unit's cost, or plasma for machines.
2. **Rate: 1 % of the unit's resource value per game hour** (a Légionnaire 25/h). An army worth one day of production then costs 40–50 % of mushroom production, and the plateau is about 50–60 h of production. At 0.5 % both are halved: 20–25 % share and 100–120 h. At 2 % they are doubled.
3. **Every unit pays, at the same base rate everywhere.** That includes scouts (0.13/h), founders (300/h), carriers and civilians. Alternatives: exempt civilians, or add a surcharge En campagne.
4. **Who pays: cities only,** in proportion to their mushroom production. Outposts never pay.
5. **Réfectoire.** Divisor `1 + 0.08 × level`, inside the Building level cap, no maximum level, no energy. Costs 1,500 / 2,500 at ×1.6 and 60 s at ×1.6. Requirements `command_center` 1 and `mushroom_farm` 5. Allied Reinforcements benefit, the Occupier does not.
6. **Technologies.** Rationnement and Vivres de campagne each `1 + 0.05 × level`, in the Économie branch with no plasma. Costs and requirements as in §4.2.
7. **Shortage.** A grace of 6 game hours, then Desertion at `4 % × (1 − coverage)` per game hour of stationed units: the excess halves in about 17 h. Never from movements under way. No combat malus.
8. **Warnings** at 12 h of reserves, re-armed above 24 h. A desertion summary every 6 game hours.
9. **Rollout.** 72 real hours of display only for everyone at the deploy and for each new Player, and a Letter from the game.
10. **Démobiliser** with no refund.
11. **AI:** `AI_UPKEEP_SHARE_MAX` 50 %, a Réfectoire above a 20 % share, Rationnement above 15 %.
12. **Tick:** one game minute. The HUD sawtooth is at most one minute of a city's share.

## Implementation notes

**Built.**
- **Core.**
  - `core/troop/constant/upkeep.ts`: `TROOP_UPKEEP` (§1.2, tested against `round(1 % × value, 2)` for every code), the reduction, Shortage, Desertion and rollout constants. Shared with the web through `@server-core/troop/constant/upkeep` (relative imports).
  - `core/troop/upkeep.ts`: divisors, positions (§1.1), `playerUpkeep`, `upkeepShares` (Fed, deficit, `ΣP = 0`), `distributeDebit`, `desertionLosses`, `upkeepStatus` and the hourly evaluation. `core/troop/view.ts`: `UpkeepView`, `ReportUpkeepMetadata`.
  - `BuildingCode.REFECTORY` (« Militaire »), `TechnologyCode.RATIONING` and `FIELD_RATIONS` (Économie), with the §10 costs and requirements. `TroopError.DISBAND_NOT_ALLOWED`, `ReportType.UPKEEP`, `AppEvent.UpkeepUpdated`.
  - `core/troop/upkeep-letter.ts`: the French copy of the rollout Letter.
- **Server.**
  - Migration `00046_troop_upkeep` (§11). Repository `player_upkeep` (rows, the grouped stack query, battle cells, `report_upkeep`); `resource_stock.debitMushroom` (§2.3).
  - `app/service/upkeep.ts`: `readUpkeep` (one grouped `troop` query, open occupations, `refectory` levels, the two technologies, the 072 production loader and the city stocks), `cityUpkeepShare`, `movementUpkeep`, `upkeepStateOf`.
  - `app/command/troop/upkeep-tick.ts` on the stately pg-boss queue `troop.upkeep` (`adapter/job-queue/troop/upkeep.ts`), every `upkeepTickIntervalMs()` = `max(5_000, 60_000 / gameTimeScale)`, retention 15 (high-frequency list). It creates missing rows (`charge_from` 72 h ahead), charges from `charge_from`, runs the hourly evaluation, writes the four reports (`upkeep-report.ts`) and applies Desertion: a Field post emptied leaves its cargo as Wreckage, an Occupation garrison without combat units ends `abandoned`, a stack at 0 outside an own settlement is deleted, carriers reserved by an Order and cells in battle are skipped, and carriers Assigned to a route are reconciled by the next `route.check`. `upkeep:updated` goes to real Players only.
  - `app/command/troop/disband.ts` (`POST /troop/disband`), `app/query/troop/upkeep.ts` (`GET /troop/upkeep`).
  - `GET /city/:city_id` gains `upkeep` (`earnings_per_second` stays gross); the city troop catalogue gains `upkeep_per_hour`; the movement estimate gains `upkeep_per_hour` and `upkeep_per_hour_en_ville`; the report read gains `upkeep` metadata.
  - Boot data step `ensureTroopUpkeepLetter` (`data_backfill` key `troop_upkeep_letter`), run before the queue is ensured.
- **AI (058).** `AiState.upkeep` from the stored row. `core/player/system/goal/upkeep.ts`:
  - `affordableArmyPower` caps the army goal (reason « entretien · puissance X/Y (abordable Z) »); no recruitment from `deficit` on, except for the defense goal (reason « entretien (deficit) »);
  - the deficit adds `rate_per_hour × SYSTEM_DEFICIT_HORIZON_HOURS` to the mushroom need;
  - a Réfectoire chain in the city with the largest garrison once the share passes 20 % and its weight is at least the mushroom deficit weight;
  - Rationnement 3 after Agronomie 5 once the share passes 15 %;
  - `disband` steps in `shortage` and `desertion`, combat stacks with the lowest power per upkeep first, down to 90 % of the affordable power (`execute.ts` case `disband`, summary label « Démobilisation »).
  - The admin brain panel shows an « Entretien » section (`AdminSystemPlayerBrain.upkeep`).
  - `scripts/ai-simulate.ts` runs the upkeep at each AI tick, charged from the start, and checks that no AI enters a Shortage.
- **Web.**
  - `modules/troop/upkeep/`: `UpkeepCard` (« Entretien de l'armée », id `entretien`), `TroopDisband`, `HudUpkeepBadge`, `UpkeepProductionLines`, the ws listener and its radio copy, `useUpkeep` / `useDisbandTroops`, formatters.
  - HUD net mushroom rate and tooltip, `tickedStock` lowering a full store, the resource panel lines and footer, the dashboard production card, recruitment lines (per unit and batch), the send wizard line, the four report details, Réfectoire and technology effect lines, translations.
  - Placeholder pictures (`public/buildings/refectory*`, `public/technologies/{rationing,field_rations}*`), tinted variants made with `sharp`.

**Measurements** (throwaway `postgres:16` container on port 55447; 400 Players, 2,000 cities, 40,000 cells, 16,001 buildings, 1,600 technology rows, 8,000 troop rows, which is larger than the live alpha):
- Migration `00046`: up ≈ 330 ms, down ≈ 190 ms, up ≈ 320 ms. These are the `db:migrate` times (1,137 / 1,001 / 1,127 ms) minus the 810 ms of a no-op run (tsx start and connection).
- After up: 400 `player_upkeep` rows with `charge_from` 72 h ahead, 2,000 `refectory` rows (an existing level-2 row kept, not duplicated), 800 technology rows. Down removes them all; up again restores them.
- Boot step `troop_upkeep_letter`: 380 Letters (the 20 System-controlled Players are skipped) in 510 ms; the second run does nothing in 2 ms.
- Upkeep tick on the same data: 260–360 ms per minute during the grace, 1.9 s on an hour boundary where all 400 Players are evaluated.
- AI simulation (`ai:simulate`, 7 game days, scale 20, upkeep charged from the start): every check passes, both AIs found 2 cities and reach army power 40, no AI is ever in Shortage, no tick or job error; at the end each AI pays about 1,455 mushroom per game hour for about 208,000 produced (0.7 %).

**Deviations.**
- **Reads are live.** `GET /troop/upkeep`, the city share and the HUD read the upkeep with the tick's loader, so a Démobiliser or a finished Réfectoire shows at once. The stored rates feed the AI state and the admin stats. The Shortage state always comes from the row.
- **Positions.** An occupied city is En campagne for everyone, its owner's troops included (the occupied city still pays its share). Troops in a foreign city that is not occupied count as a Reinforcement (host Réfectoire) with no alliance check: no other troops can stand there.
- **Grouped query and battle cells** live on the new `player_upkeep` repository, not on `troop`.
- **Report coordinates** are the Player's first city.
- **Rates in the web** are per real hour, from per-second city figures.
- **Production card.** « Entretien des troupes » is a line under the breakdown table, not a row of `ui/production-breakdown-table.tsx`, to keep that table untouched (slice 076 changes it).
- **Démobiliser** sits in the troop details panel of each garrison stack (city or outpost), which opens from the garrison list, with the count input and the `ConfirmButton`.
- **Radio links** go to the troop page of the stored location.
- **Report details** use slice 075's layout: `upkeepView` (`report/upkeep-details.tsx`) builds the headline, key facts, next steps (« Démobiliser des unités » or « Voir l'entretien de l'armée » toward the troop page, « Acheter des champignons » toward the exchange) and details. The headlines are in 075 §3.5. The list shows no outcome word for `upkeep` (075 keeps it for battles and spy missions).
- **AI.** The affordable power scales each power unit's upkeep by `U / U_raw`, so reductions raise it. Rationnement stops at level 3. The Réfectoire is chosen only when its weight reaches the mushroom deficit weight. Vivres de campagne stays out of the AI order (out of scope).
- **File layout.** The web files live under `modules/troop/upkeep/` rather than `modules/troop/{upkeep-card,ws-listener,…}`; divisors are in `core/troop/upkeep.ts`, not `core/technology/constant/bonus.ts`.
