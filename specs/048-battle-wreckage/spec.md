# Slice 048 — Battle wreckage

**Status**: Implemented on `main` (slice 048): migration `00024_battle_wreckage` (`cell_wreckage`, `wreckage_knowledge`), wreckage from destroyed units (30 / 15 / 20 %), the winner's automatic haul after loot with delivery per battle kind (captured or held location stock, or the carriers' return trip after a field or temporary-outpost win), the loot fix (no loot on a city or permanent-outpost capture, loot delivered home otherwise), knowledge records from battles, spy successes, explore arrivals and own pickups (`revealWreckage`), the « Récupérer » movement (`collect`, local pickup 300 s), `GET /world/wreckage`, the `WorldEventPort` (no-op until 053) and the web map layer, drawer, cell menu, send wizard and report lines. See [Implementation notes](#implementation-notes).

**Index**: Battle wreckage

## Summary

Every battle leaves **wreckage** (FR *épaves*): a share of the resource cost of the troops and defenses destroyed in it ([`024`](../024-player-combat-pvp/spec.md), [`029`](../029-city-defenses/spec.md)). Decisions: [`docs/richness-decisions.md`](../../docs/richness-decisions.md) (« Battle wreckage »).

1. **Automatic haul**: right after the battle, the winner's surviving carriers take wreckage with the capacity **left after loot**.
2. **Cell storage**: whatever the winner cannot carry stays on the cell **indefinitely**. It accumulates across battles. Any cell can hold it, including an empty field cell.
3. **Hidden**: battle wreckage does not show on the map. A player learns about it from a battle they took part in, a **spy report** ([`030`](../030-intelligence/spec.md)) on the cell, an **exploration** of the cell (`explore`, [`010`](../010-troop-movement-combat/spec.md), redefined by [`049`](../049-exploration-sites-events/spec.md)) or their own pickup. Each of these writes a **per-player knowledge record**: the amounts seen and when. The one exception is **visible** wreckage placed by a world event (the « Convoi écrasé » of [`053`](../053-world-events/spec.md)), shown to everyone who explored the cell.
4. **« Récupérer »**: a new movement (`collect`) in which carriers and salvagers pick wreckage up and bring it home. Anyone can send one.
5. **Map and wizard**: a wreckage marker appears only for players who know about the cell (or, for visible wreckage, who explored it). The cell drawer gets an « Épaves » line, and the cell menu and send wizard get the « Récupérer » action ([`044`](../044-world-map-revamp/spec.md), [`045`](../045-movements-revamp/spec.md)). Battle, spy and exploration reports gain wreckage lines.
6. **Loot fix**: loot taken after a field or temporary-outpost win now travels home with the carriers, and a capture no longer loots the stock it captures ([Loot and haul](#loot-and-haul)).

**Depends on**: [`010`](../010-troop-movement-combat/spec.md) (movements, return trips), [`012`](../012-communication-reports/spec.md) (reports), [`015`](../015-resources-model/spec.md) / [`026`](../026-plasma-economy/spec.md) / [`035`](../035-faction-exchange/spec.md) (resources, plasma, water), [`016`](../016-system-controlled-players/spec.md) (system players), [`024`](../024-player-combat-pvp/spec.md) (battle outcomes, loot), [`028`](../028-command-center-shelter/spec.md) (movement cap, shelter), [`029`](../029-city-defenses/spec.md) (defenses and their costs), [`030`](../030-intelligence/spec.md) (spy reports), [`033`](../033-alliances/spec.md) (reinforcements), [`034`](../034-rankings/spec.md) (values, military credit), [`039`](../039-confederation-identity/spec.md) (carrier bonus), [`044`](../044-world-map-revamp/spec.md) (map), [`045`](../045-movements-revamp/spec.md) (movements page, send wizard). Referenced by [`049`](../049-exploration-sites-events/spec.md) and [`050`](../050-relics/spec.md) (`revealWreckage`), [`052`](../052-quests-and-achievements/spec.md) (`wreckage_collected`), [`053`](../053-world-events/spec.md) (visible event wreckage, horde battles), [`054`](../054-player-profiles/spec.md) (same battle outcome transaction).

**Implementation order** (the seven richness slices, one migration each in this order): **048** (`00024_battle_wreckage`) → [`054`](../054-player-profiles/spec.md) (`00025_player_profiles`) → [`052`](../052-quests-and-achievements/spec.md) (`00026_objectives`) → [`049`](../049-exploration-sites-events/spec.md) (`00027_exploration_sites`) → [`050`](../050-relics/spec.md) (`00028_relics`) → [`051`](../051-lore-and-story-content/spec.md) (content only, no migration) → [`053`](../053-world-events/spec.md) (`00029_world_events`). No hard dependency forces another order: every call from an earlier slice into a later one goes through a port bound to a no-op until the later slice ships. This slice comes first and needs nothing from the others. It creates the `WorldEventPort` (`app/port/world-event.ts`) with `onWreckageEmptied`, a no-op until [`053`](../053-world-events/spec.md) binds it, and the `visible` / `world_event_id` columns that only 053 fills. [`052`](../052-quests-and-achievements/spec.md) later adds the `wreckage_collected` count to the « Récupérer » arrival, and [`049`](../049-exploration-sites-events/spec.md) / [`050`](../050-relics/spec.md) call `revealWreckage`.

## Decisions (locked)

| Topic | Decision |
| --- | --- |
| **What becomes wreckage** | Every troop and defense unit **destroyed** in a battle, on both sides. This is the same set of loss lines that feeds the military credit ([`034`](../034-rankings/spec.md)), minus units that are consumed rather than destroyed (minefields, holo decoys) and mycelium walls that grow back. |
| **Share per resource** | **30 %** of plastic cost, **15 %** of mushroom cost, **20 %** of plasma cost. Water is never wreckage. Unit costs are taken without reductions, as in rankings. |
| **Haul priority** | **Loot first, wreckage second.** Wreckage left behind stays on the cell. Stock left unlooted goes back to the defender. On a **capture**, loot is skipped and the whole carrier capacity goes to wreckage (see [Loot and haul](#loot-and-haul)). |
| **Who hauls** | The **winner's surviving carriers** (`carrier` combat role), with the faction logistics bonus ([`039`](../039-confederation-identity/spec.md)). The attacker hauls when it wins (`attacker_wins`). The host hauls when it wins while holding a city or outpost. A draw hauls nothing. |
| **Haul order** | Plasma → plastic → mushroom (scarcest first), each `min(available, remaining capacity)`. Capacity counts **units**, as for loot. |
| **Storage** | One row per cell, `cell_wreckage`. Amounts add up across battles. **No decay.** It belongs to the cell, not to its owner: a capture changes nothing. |
| **Visibility** | Hidden. Only knowledge records (`wreckage_knowledge`) drive the map, drawer, menu and wizard. A record holds the **amounts the player last saw and when**, and it does not follow later changes. **Exception**: a row with `visible = true` (world event wreckage, [`053`](../053-world-events/spec.md)) is shown live to every player who explored the cell, ignoring the knowledge rule ([Visible event wreckage](#visible-event-wreckage)). |
| **Revealed by** | Being a human participant in a battle on the cell, a **successful spy report** on the cell (any tier), an **exploration** arriving on the cell (`explore`, including the expeditions and `reveal_area` effects of [`049`](../049-exploration-sites-events/spec.md) and relic `reveal_area` powers of [`050`](../050-relics/spec.md), all through `revealWreckage`), or the player's own « Récupérer » arrival. |
| **« Récupérer »** | New `MovementAction.COLLECT` (`collect`). Any player, any explored cell, foreign settlements included. Only `carrier` and `salvager` role troops. No combat, and nobody is notified. The first arrival takes what it can carry. It counts toward the movement cap and is checked at creation ([Movement cap](#movement-cap)). |
| **Rankings** | Collected wreckage is plain resources: it does **not** count as military value, and the military credit is unchanged. |
| **Shelter** | Wreckage in cell storage is never sheltered and never looted. Once deposited into a stock, it is ordinary stock. |
| **System players** | Their losses leave wreckage. They **haul automatically** like anyone (same outcome code). They send no « Récupérer » and keep no knowledge records. |

## Vocabulary

Add to `CONTEXT.md`:

> **Wreckage**:
> Resources (FR *épaves*) left on a cell by the troops and defenses destroyed in battles there. They stay until someone collects them, and only Players who have seen them know they are there.
> _Avoid_: debris, ruins (a terrain type), loot, scrap

## Wreckage of a battle

### Destroyed lines

Computed once in `applyBattleOutcomes` (`app/command/combat/apply-battle-outcomes.ts`). It reads the battle state that the military credit already uses (`core/ranking/military.ts`):

| Source | Lines |
| --- | --- |
| Attacker losses | `state_json.cumulative_attacker_losses` |
| Defender losses | `state_json.cumulative_defender_losses`: host troops, reinforcement troops ([`033`](../033-alliances/spec.md)), defenses |
| Destroyed with a capture | On `attacker_wins`: `state_json.defender_stacks` still standing (non-combat troops, unarmed defenses), which the capture destroys (same `destroyed_defender_stacks` as `creditMilitaryValue`). Empty for a horde battle ([`053`](../053-world-events/spec.md)), which never captures. |

| Excluded | Why |
| --- | --- |
| `minefield`, `holo_decoy` | Consumed by their own use ([`029`](../029-city-defenses/spec.md), [`039`](../039-confederation-identity/spec.md)): nothing is left. Constant `WRECKAGE_EXCLUDED_DEFENSES`. |
| Regrown `mycelium_wall` units | Subtract `regrown_defenses` ([`036`](../036-faction-symbiosis/spec.md)) from the wall loss line: they did not stay destroyed. |
| Scouts destroyed by a failed spy mission | Not a battle ([`030`](../030-intelligence/spec.md)). |

### Formula

```
unit_cost(line) = PricingService.getTroopCost / getDefenseCost(code, count = 1) with every reduction level at 0   // as RankingService
created_r       = floor( Σ_lines line.count × unit_cost(line)_r × WRECKAGE_SHARE_r )      r ∈ { plastic, mushroom, plasma }
```

| Resource | `WRECKAGE_SHARE` | Rationale |
| --- | --- | --- |
| plastic | 0.30 | Hulls, plating and frames are what remains on the ground. |
| mushroom | 0.15 | Organic matter mostly rots or burns. |
| plasma | 0.20 | Some cells survive intact. |
| water | 0 | Water is never part of a unit cost, and spilled water is lost. |

Constant `WRECKAGE_SHARE` in `core/wreckage/constant/share.ts`, exported by the API client. The pure function is `WreckageService.fromBattle({ state_json, attacker_wins, regrown_defenses }) → Wreckage` (`{ plastic, mushroom, plasma }`) in `core/wreckage/service.ts`.

**Examples** (current costs): 100 `legionnaire` (1 250 / 1 250) destroyed → 37 500 plastic, 18 750 mushroom. 10 `plasma_battery` (1 500 / 1 000 / 300) → 4 500 plastic, 1 500 mushroom, 600 plasma. 50 `minefield` consumed → nothing.

## Loot and haul

### Order inside `applyBattleOutcomes`

1. Resolve the outcome (unchanged): `attacker_wins`, retreat, capture.
2. **Loot** ([`024`](../024-player-combat-pvp/spec.md), [`028`](../028-command-center-shelter/spec.md)) on an attacker win against a **field stack or temporary outpost**. Loot is **skipped on a city or permanent outpost capture**, because the whole stock changes hands with the location ([Assumptions](#assumptions-confirm-on-review) 3).
3. Add `created` to the cell's storage (`cell_wreckage`, row-locked: `SELECT … FOR UPDATE`, inserted when missing).
4. **Haul** from the cell storage total (this battle's wreckage plus whatever was already there) with the winner's free capacity.
5. **Deliver** the haul (table below). Anything that does not fit in the destination stock goes back to the cell storage.
6. Write the knowledge records of the human participants with what is **left** on the cell.
7. Battle reports carry the wreckage block.

Later slices insert their own steps into the same `runCommand('combat:apply-outcomes')` transaction, without changing the order above: [`054`](../054-player-profiles/spec.md) `recordBattleStats` right after `creditMilitaryValue`, followed by [`052`](../052-quests-and-achievements/spec.md) `ObjectiveRecorder.notify`; [`050`](../050-relics/spec.md) relic theft after the ownership transfer of step 1, before the reports; [`053`](../053-world-events/spec.md) the horde branch (no capture, no haul, see [Delivery](#delivery)).

### Haul

```
capacity = Σ surviving winner carriers × transport_capacity × logistics.transport_capacity   // TroopService.getTotalTransportCapacity, as loot
free     = capacity − (loot.plastic + loot.mushroom + loot.plasma + loot.water)              // units, as loot
for r in [plasma, plastic, mushroom]:
  hauled_r  = min(storage_r, free)
  storage_r −= hauled_r
  free      −= hauled_r
```

| Winner | Carriers counted | Haul |
| --- | --- | --- |
| Attacker (`attacker_wins`) | Surviving attacker `carrier` stacks | Yes |
| Host, winner `defender`, target **city or outpost** | Surviving host `carrier` stacks on the cell (reinforcements are combat-only, [`033`](../033-alliances/spec.md)) | Yes |
| Host, winner `defender`, target **field stack** | — | **No**: there is no location to deliver to, and the stack stays put. The wreckage stays on the cell, and the host knows about it. |
| Draw (or any non-`attacker_wins` attacker « win ») | — | No |

### Delivery

| Case | Where the haul goes |
| --- | --- |
| Attacker captures a **city** | The captured city's stock, `ResourceStockEntity.depositUpToCapacity` with the city's warehouse capacity. Overflow goes back to the cell storage. |
| Attacker captures a **permanent outpost** | The captured outpost's stock (outpost warehouse capacity). Overflow goes back to the cell storage. |
| Attacker wins against a **field stack** or **temporary outpost** | Every surviving attacker carrier leaves in an **automatic return trip** (`base`, `is_return = true`, [`045`](../045-movements-revamp/spec.md)) to the attack's origin (`movement.origin`) carrying **loot + haul**. Combat troops stay on the cell as today. The trip is created with `TroopService.createMovement` and scheduled like other return trips; it counts toward the movement cap but is never checked ([Movement cap](#movement-cap)). On arrival, `finishTroopBaseMovement` deposits as for any return trip. Nothing to carry → the carriers stay with the army (today's behavior). |
| Host holds a **city** or **outpost** | That location's stock (warehouse capacity). Overflow goes back to the cell storage. |
| **Horde** wins against a city ([`053`](../053-world-events/spec.md)) | **No haul and no capture.** The horde loots the city with the [`028`](../028-command-center-shelter/spec.md) city formula (shelter applies); that loot is removed from the stock and **credited to no one** (the horde vanishes after its battle). This is the only case where loot is removed without being delivered, and it is deliberate. All of the battle's wreckage stays on the city's cell. |

The return trip in the third row also fixes a current bug: loot taken from a field stack or temporary outpost is removed from the target's stock today but is never credited anywhere, and on a city capture loot even shrinks the stock the attacker has just captured. After this slice, loot is either **delivered home** (field stack, temporary outpost) or **not taken at all** (city or permanent-outpost capture: the whole stock changes hands). Every later slice relies on this rule: [`053`](../053-world-events/spec.md) horde loot (row above) and [`050`](../050-relics/spec.md) relic theft on capture, which is independent of loot ([Assumptions](#assumptions-confirm-on-review) 3).

### Battle report

`ReportBattleOutcome` (`core/combat/type/report-battle-metadata.ts`, stored in `report_battle.outcome_json`) gains an optional `wreckage`. Older reports lack it and show no line.

```ts
type ReportBattleWreckage = {
  created: Wreckage            // this battle's wreckage (all perspectives)
  hauled: Wreckage             // what the reader's side hauled; zeros for the loser and for reinforcements
  hauled_to: 'location' | 'return_trip' | null
  returned_overflow: Wreckage  // part of the haul that did not fit in the stock and went back to the cell
  left: Wreckage               // total left on the cell after the haul (all perspectives)
}
type Wreckage = { plastic: number; mushroom: number; plasma: number }
```

| Perspective | Report lines (FR) |
| --- | --- |
| All | « Épaves laissées par la bataille : ▣ 37 500 ◍ 18 750 ✦ 600 » |
| Winner (hauled > 0) | « Vos transporteurs ont récupéré ▣ 10 000 ✦ 600 » + « Livré à <ville> » / « En route vers <origine> » (the return trip links to `…/world/movement/$movementId`) + « Entrepôts pleins : ▣ 2 000 laissés sur place » when `returned_overflow` is not zero |
| All, left > 0 | « Restent sur la case (x, y) : ▣ 27 500 ◍ 18 750 » + « Récupérer » (opens the send wizard with `action=collect`, `x`, `y`) |
| All, left = 0 | « Plus aucune épave sur la case. » |

The attacker's `resources` column keeps meaning « loot gained ». Hauled wreckage is never added to it.

## Knowledge records

### Meaning

`wreckage_knowledge` stores **one row per (player, cell)**: the amounts the player **last saw** on that cell, when, and how. It is a snapshot. Another player's pickup, a later battle the player did not take part in, or a haul into a stock never updates it. The UI therefore always says « vu il y a … ».

### When a record is written

| Event | Players | Amounts written | `source` |
| --- | --- | --- | --- |
| Battle outcome on the cell | Human attacker, human host, human reinforcement owners | `left` after the haul | `battle` |
| Successful `spy` arrival on the cell ([`030`](../030-intelligence/spec.md), any tier) | Spy owner | Current storage | `spy` |
| `explore` arrival on the cell ([`010`](../010-troop-movement-combat/spec.md); plain explore, trouvaille or expedition of [`049`](../049-exploration-sites-events/spec.md)) | Explorer | Current storage | `exploration` |
| `reveal_area` effect of a site event ([`049`](../049-exploration-sites-events/spec.md)) or of a relic power ([`050`](../050-relics/spec.md)) | Visitor / relic holder | Current storage of each cell of the disc | `exploration` |
| « Récupérer » arrival | Collector | Storage **after** their pickup | `collect` |

- **Upsert** on `(player_id, cell_id)`: amounts, `seen_at = event time`, `source`.
- When all the amounts seen are 0, the row is **deleted** (the player saw an empty cell).
- A failed or aborted spy mission writes nothing. The `explore` reveal only covers the destination cell (`AppService.getExploredCellIds` returns that one cell today).
- One shared helper does the write: `revealWreckage({ player_ids, cell_ids, seen_at, source })` (`app/command/wreckage/reveal.ts`), which reads the storage of every listed cell in the caller's transaction (one query). [`049`](../049-exploration-sites-events/spec.md) and [`050`](../050-relics/spec.md) call the same helper, with the same name, wherever they reveal cells.
- System players get no records (the helper drops `system_controlled` players).

### Retention

Records are kept until the player sees the cell empty or the player is deleted (`on delete cascade`). There is no cap: a record exists only for a cell where the player saw wreckage.

## Visible event wreckage

[`053`](../053-world-events/spec.md) places the « Convoi écrasé » stash in this storage. Such a row differs from battle wreckage in three ways:

| Field / rule | Battle wreckage | Event wreckage |
| --- | --- | --- |
| `cell_wreckage.visible` | `false` | `true` |
| `cell_wreckage.world_event_id` | `null` | The owning world event (plain uuid, [`053`](../053-world-events/spec.md)) |
| Who sees it | Players with a knowledge record | **Every player who explored the cell** (`exploration_cell`), with the **live** amounts, ignoring the hidden / knowledge rule. Players who have not explored the cell see nothing here (053 still shows its event point on its own map layer). |
| « Récupérer » | Unchanged | Unchanged: same movement, same rules (the cell must be explored), first come, first served |
| When emptied | Row deleted | Row deleted, then `WorldEventPort.onWreckageEmptied({ world_event_id, at })` in the same transaction (bound to `WorldEventService.onWreckageEmptied` by 053; a no-op before) |
| End | Never (no decay) | 053 deletes the row and the `wreckage_knowledge` rows of that cell when the event finishes |

- 053 creates the row only on a cell without a `cell_wreckage` row. A battle on that cell later adds its wreckage to the same row: it becomes visible and ends with the event.
- Any change that deletes a row with a `world_event_id` (a pickup, or a battle haul that empties it) calls `onWreckageEmptied`.
- Knowledge records are still written as usual on that cell; `GET /world/wreckage` returns the live visible entry instead of the record.
- Repository additions: `cell_wreckage.createVisible({ cell_id, world_event_id, amounts })`, `deleteByWorldEvent({ world_event_id })`.

## « Récupérer » movement

### Creation (`POST /troop/movement`, `action: 'collect'`)

Rules run in this order, inside `createTroopMovement`:

| Rule | Error (FR copy) |
| --- | --- |
| Destination cell explored by the player (`exploration_cell`) | `wreckage:cell-not-explored` (« Explorez d'abord cette case. ») |
| Only `carrier` and `salvager` role troops ([`troop_role`](../009-troops-stationary/spec.md)), at least one unit | `wreckage:collector-only` (« Seuls les transporteurs et les récupérateurs peuvent récupérer des épaves. ») |
| No cargo | `troop:movement:transport-resources-not-allowed` (existing) |
| Movement cap ([`028`](../028-command-center-shelter/spec.md)) | `troop:movement:limit-reached` (existing) |

- **No knowledge requirement**: a blind pickup is allowed. It costs a movement and the trip, and it reveals the cell on arrival. The web only offers the action when the player knows about wreckage there (below).
- **Any destination**: empty cells, own, allied, same-faction or enemy settlements. Collectors pick up outside the walls: there is no battle, the settlement's owner is not notified, and its garrison does not react.
- **Same cell as the origin** (« local pickup »): allowed, unlike other actions. Duration `WRECKAGE_LOCAL_COLLECT_SECONDS` = **300** instead of the distance formula. There is no return trip (see Arrival).
- Duration otherwise follows the troops' speed like any movement. Carriers and salvagers are non-combat units, so the logistics speed bonus applies ([`039`](../039-confederation-identity/spec.md)).
- `MovementKind`: `outgoing`. Its return trip is `return` ([`045`](../045-movements-revamp/spec.md)).

### Capacity

`capacity = TroopService.getTotalTransportCapacity({ troops, carrier_capacity_multiplier: logistics.transport_capacity })`: carriers (10 000 per unit, × 1.10 Confederation) and salvagers (200 per unit). It counts **units**, like the battle haul (not `resource_transport_weight`, see [Assumptions](#assumptions-confirm-on-review) 5).

### Movement cap

The [`028`](../028-command-center-shelter/spec.md) rule, stated identically in every richness slice: every movement row of the player counts, except exchange convoys and their return trips ([`035`](../035-faction-exchange/spec.md)) and horde movements ([`053`](../053-world-events/spec.md)); a movement the player sends is checked at creation, and automatic return trips are counted but never checked. Here: a `collect` movement (remote or local pickup) counts and is checked; its return trip, and the carriers' return trip after a field win, count and are never checked.

### Arrival (`sagaFinishCollect` → `finishTroopCollectMovement`)

New case `MovementAction.COLLECT` in `app/saga/finish/movement.ts`, command `app/command/troop/movement/finish/collect.ts`, one `runCommand('troop:finish:collect')` transaction:

1. Lock the cell's `cell_wreckage` row (`FOR UPDATE`). A missing row means nothing is left.
2. `collected_r = min(storage_r, remaining capacity)` in the order plasma → plastic → mushroom. Update the row, or delete it when it is empty; deleting a row that has a `world_event_id` calls `WorldEventPort.onWreckageEmptied` ([Visible event wreckage](#visible-event-wreckage)).
3. `revealWreckage` for the collector with the amounts left (`source: 'collect'`).
4. Write the `collect` report (below).
5. **Remote pickup**: `createReturnBaseTrip({ inbound_movement, troops, arrived_at, resources: collected, schedule: 'if_future' })`. The return trip deposits like any other one.
   **Local pickup**: `resolveOwnedDepositTarget` + `depositUpToCapacity` into the origin location's stock. Overflow goes back to `cell_wreckage`. The troops are stationed back on the cell (`movement_id = null`) and the movement is deleted.

### Several collectors on one cell

- Each arrival is its own job and transaction. The row lock serialises them, so pickups happen **in arrival order**. Arrivals at the same millisecond are served in the order their jobs commit.
- The first collector takes up to its capacity, and later ones take what is left. A collector that finds nothing gets the report « Il n'y avait plus rien à récupérer : d'autres sont passés avant vous. », and its record is deleted.
- **Partial pickup** is normal: the collector's record keeps the remainder, and the marker stays.
- A battle that adds wreckage to the cell between departure and arrival makes more available. Collectors take whatever is there on arrival.

### Report

New `ReportType.COLLECT = 'collect'` (FR tab label « Récupération »). It uses the generic report row only, so no metadata table is needed:

| Report field | Content |
| --- | --- |
| `troops` | Collectors sent |
| `resources` | Collected |
| `remaining_resources` | Left on the cell after the pickup (plastic, mushroom, plasma; water 0) |
| `origin` / `destination` | As for transport |

Details (FR): « Récupération en (x, y) », « Récupéré : ▣ … ◍ … ✦ … », « Reste sur place : … » or « La case est vide. », and « Capacité : 12 000 » (shows « Capacité pleine » when the collectors filled up).

### Exploration and spy reports

| Report | Change |
| --- | --- |
| `spy` (success) | `report_spy.metadata_json` gains `wreckage: Wreckage` (current storage, zeros when none), at any tier. FR line « Épaves sur la case : … » / « Aucune épave sur la case ». Older reports lack it and show nothing. |
| `exploration` | The report row's `resources` columns (unused for this type today) hold the wreckage seen on the destination cell. FR line « Épaves découvertes : … » when not zero. [`049`](../049-exploration-sites-events/spec.md) keeps this field for plain explores and puts the wreckage seen into `wreckage_seen` of its `expedition` report. |

## Map and movements (web)

### Data

New `GET /world/wreckage`: the viewer's knowledge records, all of them (bounded by what the player has seen), plus the visible event wreckage on cells the viewer explored.

```ts
export interface WorldWreckageKnowledge {
  x: number
  y: number
  wreckage: { plastic: number, mushroom: number, plasma: number }
  seen_at: number | null                // ms; null for visible event wreckage (live amounts)
  source: 'battle' | 'spy' | 'exploration' | 'collect' | null   // null for visible event wreckage
  visible: boolean                      // true: world event wreckage (053), shown live
  world_event_id: string | null
}

export interface WorldWreckageDataResponse {
  cells: WorldWreckageKnowledge[]
}
```

- Query `wreckage_knowledge ⋈ cell` for the viewer, union `cell_wreckage` rows with `visible = true` on cells in the viewer's `exploration_cell` (the visible entry replaces a record on the same cell). One request, web key `['world', 'wreckage']`, `staleTime` 60 s.
- Invalidated on `battle:finished` and `troop:movement-finished` (spy, explore and collect arrivals) in `troop/ws-listener.ts`, and on `world-event:updated` once [`053`](../053-world-events/spec.md) ships.
- `GET /world/intel` is **unchanged**: the drawer reads wreckage from this list, which is already cached.

### World map ([`044`](../044-world-map-revamp/spec.md))

| Surface | Change |
| --- | --- |
| Layer | New toggle « Épaves » (URL token `wreckage` in `layers`), **on by default** next to « Mouvements ». It draws in the overlay layer, in the same single shape. |
| Marker | A small scrap glyph in the cell's bottom-left corner (25 % of the cell, at least 6 px), copper colour. **Solid** when seen < 24 h ago or `visible`, **faded** when older. It is drawn under settlement markers, and only for cells in `/world/wreckage`. |
| Hover card | Extra line « Épaves connues (vues il y a 3 h) », or « Épaves visibles » for visible event wreckage. |
| Drawer (« Détails ») | Line « Épaves » with the amounts (« ▣ 27 500 ◍ 18 750 ✦ 0 »), « vues il y a 3 h · par espionnage » (`source`: « bataille » / « espionnage » / « exploration » / « récupération »; « en ce moment » for visible event wreckage) and the button « Récupérer ». Without a record or visible wreckage, no line (never « aucune épave », which would leak information). |
| Cell menu: « Fouiller la case » on explored cells | Explored empty cells also offer « Fouiller la case » → `explore` (hint « Révèle les épaves éventuelles »). Today an explored cell offers no exploration (044). The server already accepts `explore` on any cell. [`049`](../049-exploration-sites-events/spec.md) keeps this entry and adds « Explorer le site » on site cells. |
| Cell menu (`mapCellActions`) | « Récupérer » → `collect` when the cell has a record or visible wreckage, on **any** explored cell kind: empty, own (including the route location's own cell, the only movement action allowed there), allied, same-faction (the « Aucune action possible » notice no longer applies when « Récupérer » is offered), enemy, system. It is disabled at the movement cap with the usual copy. |
| Movement arrows | `collect`: copper dotted arrow. |
| Legend | « Épaves connues » symbol when the layer is on. |

### Send wizard ([`045`](../045-movements-revamp/spec.md))

| Item | Change |
| --- | --- |
| Action matrix | New card **« Récupérer »**, offered on every destination kind except `unexplored` **when the viewer has a record for the cell or the cell holds visible wreckage** (from `/world/wreckage`). With a prefilled `action=collect` and no entry, the card is still offered with the hint « Aucune épave connue ici : vous irez à l'aveugle. ». |
| « Explorer » on `empty` | Offered on explored empty cells too (label « Fouiller la case », same hint as the map), so a player without Espionnage can look for wreckage on a field cell. |
| `friendly` destination | No longer blocks « Suivant » when « Récupérer » is offered. |
| Own location as destination | Allowed for « Récupérer » only (local pickup). The summary shows « Durée : 5 min ». |
| Troops | Selectable: `carrier` and `salvager` roles. Other rows are disabled with « Seuls les transporteurs et les récupérateurs ramassent les épaves. » |
| Capacity bar | « Capacité 12 000 / épaves connues 8 400 » (units, with the Confederation bonus from the estimate). It warns « Capacité insuffisante pour tout ramasser » when it is lower (not blocking). |
| Summary | « Épaves vues il y a 3 h : la quantité a pu changer. » (visible event wreckage: « Premier arrivé, premier servi. ») |
| Labels | `MovementActionLabels.collect` « Récupérer ». List rows « Récupérer ». Error copy for `wreckage:collector-only` and `wreckage:cell-not-explored` in `helpers/error-translations.ts`. |

### Reports page

`collect` details, wreckage lines in `battle`, `spy` and `exploration` details (copy above). The battle report's « Récupérer » button deep-links into the wizard.

## Rankings, shelter, capture

| Topic | Rule |
| --- | --- |
| Military value ([`034`](../034-rankings/spec.md)) | Unchanged: losses inflicted are credited as today. Wreckage hauled or collected is **not** military value. |
| Global / economy value | Unaffected. Resources in stock never count in rankings. |
| Shelter ([`028`](../028-command-center-shelter/spec.md)) | Never applies to cell storage. Wreckage is not in a stock until it is deposited. After deposit it is ordinary stock: sheltered and lootable by the usual rules. |
| Loot | Loot reads the target's `resource_stock` only, never `cell_wreckage`. |
| Capture | `cell_wreckage` is per cell. A city or outpost changing hands does not move or reveal it. A capture takes no loot: the whole stock changes hands ([Delivery](#delivery)). |
| Outpost deleted / temporary outpost destroyed | Storage stays on the cell. |

## System players

| Area | Rule |
| --- | --- |
| Wreckage | Their destroyed units create wreckage like anyone's. |
| Automatic haul | Applied in `applyBattleOutcomes` without a special case: a system winner's carriers haul into the system city or outpost (or ride home with a field win). |
| « Récupérer » | Not used by the planner ([`016`](../016-system-controlled-players/spec.md)) in this slice. No new category. |
| Knowledge | None stored for system players. |
| Planner side effect | The planner's attack scoring ignores wreckage. Ash Liturgy carriers may come home with hauls, which the existing transport logic treats like any cargo. Horde movements of [`053`](../053-world-events/spec.md) never haul. |

## API

| Method | Path | Change |
| --- | --- | --- |
| `POST` | `/troop/movement` | Accepts `action: 'collect'` (rules above). |
| `GET` | `/troop/movement/estimate` | Accepts `collect`. Returns `transport_capacity` as for transport. Local pickup duration is 300 s. |
| `GET` | `/world/wreckage` | **New**, auth required (shape above: knowledge records + visible event wreckage on explored cells). |
| `GET` | `/communication/report/:id` | `collect` type. Battle `outcome.wreckage`, spy `wreckage`, exploration `resources` = wreckage seen. |

API client: `MovementAction.COLLECT`, `ReportType.COLLECT`, `WRECKAGE_SHARE`, `WRECKAGE_LOCAL_COLLECT_SECONDS`, `endpoints/world/wreckage.ts` (`client.world.getWreckage`), `ReportBattleWreckage` in `types/report-battle.ts`, `wreckage?` in the spy metadata type.

## Persistence

Migration `00024_battle_wreckage` (first in the implementation order given under **Depends on**):

| Table / column | Content |
| --- | --- |
| `cell_wreckage` | `cell_id uuid primary key references cell(id)`, `plastic integer not null default 0`, `mushroom integer not null default 0`, `plasma integer not null default 0`, `visible boolean not null default false`, `world_event_id uuid null` (no foreign key: the `world_event` table comes with [`053`](../053-world-events/spec.md)), `updated_at timestamptz not null default now()`. A row exists only while at least one amount is above 0. Partial index on `world_event_id` where not null. |
| `wreckage_knowledge` | `player_id uuid references player(id) on delete cascade`, `cell_id uuid references cell(id)`, `plastic`, `mushroom`, `plasma` (`integer not null`), `seen_at timestamptz not null`, `source text not null`. Primary key `(player_id, cell_id)`. |

- No backfill: past battles leave no wreckage.
- `movement.action` is text, so `collect` needs no schema change. `report.type` likewise.
- Repositories: `cell_wreckage` (`getForUpdate`, `add`, `save`, `delete`, `createVisible`, `deleteByWorldEvent`, `listVisibleOnExplored`), `wreckage_knowledge` (`upsertMany`, `deleteMany`, `deleteByCell`, `listByPlayer` joined to cell coordinates).

## Server structure

| File | Role |
| --- | --- |
| `core/wreckage/constant/share.ts` | `WRECKAGE_SHARE`, `WRECKAGE_EXCLUDED_DEFENSES`, `WRECKAGE_HAUL_ORDER`, `WRECKAGE_LOCAL_COLLECT_SECONDS` |
| `core/wreckage/service.ts` | `fromBattle`, `haul({ storage, capacity }) → { hauled, storage }`, `isEmpty` |
| `core/wreckage/error.ts` | `WreckageError.COLLECTOR_ONLY`, `CELL_NOT_EXPLORED` |
| `core/troop/service.ts` | `assertCollectArmy({ move_troops })` |
| `app/command/combat/apply-battle-outcomes.ts` | Steps 2–6 of [Loot and haul](#loot-and-haul). Loot skipped on capture. Carriers' return trip. |
| `app/command/communication/report/create-battle.ts` | `outcome.wreckage` per perspective |
| `app/command/wreckage/reveal.ts` | `revealWreckage` |
| `app/port/world-event.ts` | `WorldEventPort` with `onWreckageEmptied` (no-op adapter until [`053`](../053-world-events/spec.md); [`050`](../050-relics/spec.md) adds `triggerStory` and `finish`) |
| `app/command/troop/movement/create.ts` | `collect` rules, local pickup duration |
| `app/command/troop/movement/finish/collect.ts`, `app/saga/finish/collect.ts`, `app/saga/finish/movement.ts` | Arrival |
| `app/command/troop/movement/finish/{spy,explore}.ts` | Call `revealWreckage`, write report fields |
| `app/query/world/wreckage.ts`, `web/handler/world/wreckage.ts`, `web/router.ts` | `GET /world/wreckage` |

## Testing

| Area | Cases |
| --- | --- |
| Formula | 30 / 15 / 20 % per resource, floored on the total. Minefields and decoys excluded. Regrown walls subtracted. Capture adds the standing defender stacks. Reinforcement losses included. No water. |
| Haul | Loot first, then plasma → plastic → mushroom with the free capacity. Logistics bonus. Capture skips loot and uses the full capacity. Draw hauls nothing. A host holding a field stack hauls nothing. Pre-existing storage is hauled after this battle's wreckage is added. |
| Delivery | Captured city or outpost stock up to warehouse capacity, overflow back to storage, no loot taken. Field or temporary-outpost win → carriers' return trip with loot + haul, combat troops stay, counted but cap not checked. Host city stock on a defender win. |
| Storage | Accumulates across two battles. Row deleted when empty. Unchanged by a capture. Never looted or sheltered. |
| Visible event wreckage | Visible row shown live to players who explored the cell, not to others, no record needed. Pickup that empties it calls `onWreckageEmptied` once (port stub). A battle haul that empties it also calls it. `deleteByWorldEvent` removes the row and the cell's knowledge records. |
| Knowledge | Battle writes `left` for the human attacker, host and reinforcement owners, not system players. Spy success at tier 1 writes, failure and abort do not. Explore writes for the destination cell only. Zero amounts delete the row. Another player's pickup does not change a record. |
| « Récupérer » creation | Unexplored → `wreckage:cell-not-explored`. A combat or scout unit → `wreckage:collector-only`. Cargo refused. Cap enforced. Blind pickup allowed. Enemy settlement cell allowed. Local pickup duration 300 s. |
| « Récupérer » arrival | Takes up to capacity in order. Partial pickup keeps the remainder. Two collectors in arrival order (row lock): the second gets the rest, the third gets « plus rien ». Return trip carries the pickup. Local pickup deposits with overflow back to storage and re-stations the troops. Report fields. |
| Reports | Battle `outcome.wreckage` per perspective (loser `hauled` zero). Spy `wreckage` field. Exploration `resources`. Older reports render without wreckage lines. |
| Rankings | Military credit identical with and without wreckage. |
| HTTP | `/world/wreckage` returns only the viewer's records with coordinates. |
| Web | Marker only for known cells, faded after 24 h. Drawer line and « Récupérer ». « Explorer » offered on explored empty cells (menu and wizard). Cell menu offers « Récupérer » on own, allied and friendly cells with a record. Wizard card, troop eligibility, capacity bar, local pickup. Error copy. Layer token round-trip. |

## Out of scope

- Wreckage decay over time.
- Wreckage from the leftover stock of a destroyed temporary outpost, or from scouts lost in failed spy missions.
- A salvager yield bonus, or technologies that raise `WRECKAGE_SHARE`.
- Sharing knowledge records with allies.
- Notifying a settlement's owner when someone collects on its cell.
- System AI sending « Récupérer » or valuing wreckage.
- An admin view of wreckage storage.

## Spec cross-links to update on implementation

| Spec | Update |
| --- | --- |
| [`010`](../010-troop-movement-combat/spec.md) | `collect` action. Carriers' return trip after a field win. `explore` reveals wreckage. |
| [`012`](../012-communication-reports/spec.md) | `collect` report type. Wreckage lines in battle, spy and exploration reports. |
| [`024`](../024-player-combat-pvp/spec.md) | Wreckage, haul, loot skipped on capture, loot delivered home after field wins. |
| [`028`](../028-command-center-shelter/spec.md) | Shelter never covers wreckage. |
| [`030`](../030-intelligence/spec.md) | Spy success reveals wreckage. |
| [`034`](../034-rankings/spec.md) | Wreckage is not military value. |
| [`044`](../044-world-map-revamp/spec.md) | « Épaves » layer, marker, drawer line, cell menu entries (« Récupérer », « Explorer » on explored empty cells), `GET /world/wreckage`. |
| [`045`](../045-movements-revamp/spec.md) | « Récupérer » card, « Explorer » on explored empty cells, local pickup, friendly destinations. |
| [`049`](../049-exploration-sites-events/spec.md) | Explore arrivals, expeditions and `reveal_area` call `revealWreckage`; expedition reports carry `wreckage_seen`. |
| [`050`](../050-relics/spec.md) | Relic `reveal_area` calls `revealWreckage`; `WorldEventPort` gains `triggerStory` and `finish`. |
| [`052`](../052-quests-and-achievements/spec.md) | `wreckage_collected` counted at the « Récupérer » arrival. |
| [`053`](../053-world-events/spec.md) | Visible event wreckage (`visible`, `world_event_id`), `WorldEventService.onWreckageEmptied` bound to `WorldEventPort`, horde battles never haul. |
| [`054`](../054-player-profiles/spec.md) | Battle record written in the same outcome transaction; wreckage changes no counter. |
| `CONTEXT.md` | **Wreckage**. |

## Implementation notes

- **Order inside `applyBattleOutcomes`**: the target outpost is read once at the start, `captures_location` is `attacker_wins` on a city or a non-temporary outpost, and loot runs only when it is false (the shelter is still read through `shelterCapacityOfTarget`, which only matters for a city target, so today it never applies to a battle loot; 053 reuses it for the horde). After the regrowth step, `resolveHauler` picks the hauler (attacker with the capacity left after loot, or the host with its own surviving carriers when it wins holding a city or outpost; `null` without free capacity, on a draw or for a host holding a field stack) and `settleBattleWreckage` (`app/command/wreckage/battle.ts`) runs steps 3–6: `WreckageService.fromBattle`, `cell_wreckage.getForUpdate`, `WreckageService.haul`, deposit into the location stock with `depositUpToCapacity` (overflow added back), `writeWreckageStorage`, then `revealWreckage` for attacker, host and reinforcement owners. Warehouse capacity: `AppService.getCityWarehousesCapacity` for a city, `getOutpostWarehousesCapacity` of the (new) owner for an outpost; a cell without a stock row sends the whole haul back to the storage.
- **Carriers' return trip**: when the attacker wins without a capture and loot + haul is not empty, every surviving attacker `carrier` stack is removed from the troops re-stationed on the cell and `createCarriersReturnTrip` creates a `base` movement with `is_return = true` from the battle cell to `movement.origin` (`TroopService.createMovement` with Propulsion and the logistics speed bonus, as `createReturnBaseTrip`), inserts the carriers on it and schedules its finish job. It is created after the troop writes and counts toward the cap without any check. Its id goes to the attacker report as `outcome.wreckage.return_movement_id` (an addition to the spec's type, needed for the « En route vers … » link). Nothing to carry → the carriers stay with the army.
- **Storage writes**: `writeWreckageStorage` (`app/command/wreckage/storage.ts`) saves the amounts while one is above 0 and deletes the row otherwise; deleting a row that has a `world_event_id` calls `Factory.getWorldEventPort().onWreckageEmptied({ world_event_id, at })` once, in the same transaction. The port (`app/port/world-event.ts`) is bound to `NoopWorldEventPort` (`adapter/world-event.ts`) until 053. `cell_wreckage.deleteByWorldEvent` is one statement (`with deleted as (delete … returning cell_id) delete from wreckage_knowledge …`). `listByCellIds` was added to the repository so `revealWreckage` reads every cell in one query.
- **`revealWreckage({ player_ids, cell_ids, seen_at, source })`**: drops system players (`player.listByIds`), reads the storage of every listed cell once, upserts `(player, cell)` records with the amounts and `seen_at`, and deletes the records of empty cells. Callers write the storage first, so the record holds what is left. Explore calls it with `AppService.getExploredCellIds` (the destination only); spy calls it after a successful roll only.
- **Reports**: `createBattleReports` takes the settlement and builds one `outcome.wreckage` per perspective (`hauled`, `hauled_to` and `returned_overflow` only for the hauling side; reinforcements never haul). The spy success metadata gains `wreckage` (zeros when none); the exploration report's `resources` hold the wreckage of the destination (water 0). `ReportType.COLLECT` uses the generic report row (`resources` = collected, `remaining_resources` = left).
- **« Récupérer »**: `createTroopMovement` checks, in this order, `exploration_cell` (`wreckage:cell-not-explored`), `TroopService.assertCollectArmy` (`wreckage:collector-only`), then the existing cargo and cap checks. A local pickup (`distance === 0`) gets `TroopService.getLocalCollectDuration()` = `scaleGameDurationMs(300 000)` through the new `duration_ms` option of `createMovement`; `POST /troop/movement/estimate` accepts an optional `action` and answers the same duration for a local `collect`. The arrival (`finishTroopCollectMovement`, `runCommand('troop:finish:collect')`) locks the row, takes `haul` with the units capacity (carriers with the logistics bonus, salvagers 200), writes the storage, reveals, writes the report, then either `createReturnBaseTrip` (remote) or deposits into the owned origin stock and merges the troops back on the cell (local, overflow back to the storage). `sagaFinishCollect` finishes the return trip at once when it is already due.
- **Shared constants**: `core/wreckage/constant/share.ts`, `core/troop/constant/faction.ts` and `core/faction/constant/logistics-modifier.ts` use relative imports because the API client now exports `WRECKAGE_SHARE`, `WRECKAGE_LOCAL_COLLECT_SECONDS`, `WreckageError`, `troop_faction` and `faction_logistics_modifier` (the last two let the collect report show the carriers' capacity with the faction bonus).
- **Web data**: `useWorldWreckage` (`modules/map/wreckage.ts`, key `['world', 'wreckage']`, 60 s) maps the list by `x:y`; `troop/ws-listener.ts` invalidates it on `troop:movement-finished` and `battle:finished`. The marker is drawn in `OverlayLayer` (before the settlement markers) as two crossed copper plates in the bottom-left corner (25 % of the cell, at least 6 px), alpha 0.45 when older than 24 h. The « Épaves » toggle writes the `wreckage` token; the default (movements + wreckage) stays out of the URL, so a URL listing tokens without `wreckage` turns the layer off.
- **Cell menu**: explored empty cells add « Fouiller la case » (`explore`, hint « Révèle les épaves éventuelles »); « Récupérer » is appended on any explored cell with a record or visible wreckage, survives the current-location filter (it is then the only movement action) and clears the same-faction / current-location notice. The drawer renders « Récupérer » inside the « Épaves » block instead of the bottom action list.
- **Send wizard**: `actionChoices` / `resolveAction` take `wreckage_known`, `requested` and `local`; « Récupérer » is the last card, the only one on the origin cell, and preselected when it is the only choice (a friendly city with a record). The destination step accepts the origin cell when the viewer knows of wreckage there or the URL asks for `collect`. The capacity bar is `send/collect-capacity.tsx`; the summary adds the record's age (or « Premier arrivé, premier servi. »). « Durée » keeps the shared `formatTime` (« 5min 0s » for a local pickup).
- **Report page**: `communication/report/wreckage.tsx` holds the battle block (« Livré à … » with the location label of the battle cell, « En route vers … » linking to the trip when a location is selected), the « Récupérer » link to `…/world/movement/send?action=collect&x=&y=` (current location from `useOptionalLocation`; no link without one), the collect details and the spy / exploration lines. « Capacité pleine » is shown when something is left after a non-empty pickup (collectors always take all they can).
- **Tests**: server — `core/wreckage/service.spec.ts`, `app/command/combat/apply-battle-outcomes-wreckage.spec.ts` (haul, delivery, storage, event port, knowledge, military credit unchanged), loot fix in `apply-battle-outcomes.spec.ts` and `apply-battle-outcomes-reinforcements.spec.ts`, `app/command/communication/report/create-battle.spec.ts` (per perspective), `app/command/troop/movement/create-collect.spec.ts`, `finish/collect.spec.ts`, `finish/spy.spec.ts`, `finish/explore.spec.ts`, `app/saga/finish/movement.spec.ts`, `app/query/world/wreckage.spec.ts`, `app/query/troop/movement/estimate.spec.ts`, `web/handler/world/map-handlers.spec.ts`, `adapter/database/repository/wreckage.spec.ts` (migration and SQL, dummy driver); test world `app/test-support/wreckage.ts`. Web — `map/{wreckage,cell-menu,overlays}.test.ts`, `map/layers.test.tsx`, `map/page.test.tsx`, `movement/send/{actions.test.ts,index.test.tsx}`, `communication/report/wreckage.test.tsx`.

> **Since [`054`](../054-player-profiles/spec.md) (implemented)**: `recordBattleStats` runs right after `creditMilitaryValue` in the outcome transaction; `loot_taken` counts the loot delivered home (field stack and temporary-outpost wins), never on a capture; wreckage changes no counter.

> **Since [`052`](../052-quests-and-achievements/spec.md) (implemented)**: `finishTroopCollectMovement` counts `wreckage_collected` with what the collectors kept (remote pickup: the haul riding home; local pickup: what fit in the stock), in its transaction; « Récupération » tasks are drawn for players owning a carrier.

## Follow-ups

- **Visual pass**: the marker glyph, the drawer block and the wizard capacity bar were not checked in a browser (running the app needs a signed-in player); verified through tests and the build only.
- **Report links outside a location**: the « Récupérer » and return-trip links need a selected city or outpost (the inbox has no route origin); without one the lines show as plain text.
- **Hover card**: the « Épaves connues » line is shown for cells and settlements, but a cell under a movement arrow shows the movement card instead.
- **Durations**: the wizard summary uses the shared « 5min 0s » duration format, not « 5 min ».

## Expeditions ([`049`](../049-exploration-sites-events/spec.md))

The explore arrival keeps calling `revealWreckage` for the destination; expedition reports carry `wreckage_seen` (trouvailles and gone sites), and `reveal_area` outcomes call `revealWreckage` for every cell of the revealed disc. « Fouiller la case » stays on explored empty cells without a site; a site cell offers « Explorer le site » instead.

## Relics ([`050`](../050-relics/spec.md))

Relic `reveal_area` calls `revealWreckage({ player_ids: [holder], cell_ids: <disc>, seen_at, source: 'exploration' })` after exploring the disc. `WorldEventPort` gained `triggerStory` and `finish` (logged no-ops in `NoopWorldEventPort` until 053). The theft roll of a capture is independent of loot and haul.

## World events ([`053`](../053-world-events/spec.md))

`WorldEventService.onWreckageEmptied` is bound to `WorldEventPort` (finishes the « Convoi écrasé »). Convoys use `cell_wreckage.createVisible` on a cell without wreckage and `deleteByWorldEvent` at the end or on cancel. Horde battles never haul and their loot vanishes (the one deliberate exception to « loot is delivered or not taken »).

## World generation ([`055`](../055-world-generation/spec.md))

Haul and « Récupérer » movements follow paths (055 §4).

## Guilds ([`056`](../056-guilds/spec.md))

The Ombres see every wreckage on the cells they explored; the « Charognard » hauls twice its capacity on « Récupérer » and reveals the wreckage of the cells it crosses; the Ombres boost multiplies salvage hauling. « Récupération » and « Rapatriement » carry collected wreckage to the requester's city.

## Evidence index

| Area | Paths |
| --- | --- |
| Domain | `apps/server/src/core/wreckage/{service,type,error}.ts`, `core/wreckage/constant/share.ts`, `core/troop/service.ts` (`assertCollectArmy`, `getLocalCollectDuration`, `createMovement` `duration_ms`), `core/troop/constant/movement-action.ts` (`COLLECT`), `core/communication/value/report-type.ts` (`COLLECT`), `core/combat/type/report-battle-metadata.ts` (`ReportBattleWreckage`), `core/intel/type.ts` (spy `wreckage`); test `core/wreckage/service.spec.ts` |
| Persistence | `apps/server/src/adapter/database/migrations/00024_battle_wreckage.ts`, `adapter/database/types.ts`, `adapter/database/repository/{cell-wreckage,wreckage-knowledge,index}.ts`, `app/port/repository/{cell-wreckage,wreckage-knowledge,generic}.ts`; test `adapter/database/repository/wreckage.spec.ts` |
| Battle outcome | `apps/server/src/app/command/combat/apply-battle-outcomes.ts` (`captures_location`, `resolveHauler`), `app/command/wreckage/{battle,storage,reveal}.ts`, `app/command/communication/report/create-battle.ts`; tests `app/command/combat/apply-battle-outcomes{,-wreckage,-reinforcements,-military}.spec.ts`, `app/command/communication/report/create-battle.spec.ts` |
| World event port | `apps/server/src/app/port/world-event.ts`, `adapter/world-event.ts`, `adapter/factory.ts` (`getWorldEventPort`) |
| Movements | `apps/server/src/app/command/troop/movement/create.ts`, `finish/{collect,explore,spy}.ts`, `app/saga/finish/{collect,movement}.ts`, `app/query/troop/movement/estimate.ts`, `web/handler/troop/movement/estimate.ts`; tests `create-collect.spec.ts`, `finish/{collect,explore,spy}.spec.ts`, `app/saga/finish/movement.spec.ts`, `app/query/troop/movement/estimate.spec.ts` |
| HTTP | `apps/server/src/app/query/world/wreckage.ts`, `web/handler/world/wreckage.ts`, `web/router.ts`; tests `app/query/world/wreckage.spec.ts`, `web/handler/world/map-handlers.spec.ts`; test world `app/test-support/wreckage.ts` |
| API client | `packages/api-client/src/endpoints/world/{wreckage,index}.ts`, `endpoints/index.ts`, `endpoints/troop/movement/estimate.ts` (`action`), `types/report-battle.ts`, `types/report-spy.ts`, `index.ts` |
| Web map | `apps/web/src/modules/map/{wreckage,search,helper,toolbar,legend,hover-card,cell-menu,page}.ts(x)`, `map/layers/overlay.tsx`, `map/drawer/cell.tsx`; tests `map/{wreckage,cell-menu,overlays}.test.ts`, `map/{layers,page}.test.tsx` |
| Web movements | `apps/web/src/modules/movement/send/{actions,search,index,step-destination,step-order,step-summary,collect-capacity}.ts(x)`, `movement/api/estimate.ts`, `movement/translations.ts`, `movement/list/row.tsx`, `troop/ws-listener.ts`, `helpers/error-translations.ts`; tests `movement/send/{actions.test.ts,index.test.tsx}` |
| Web reports | `apps/web/src/modules/communication/report/{wreckage,details,spy-details,translations}.tsx`, `location/context.tsx` (`useOptionalLocation`); test `communication/report/wreckage.test.tsx` |
| Specs | [`010`](../010-troop-movement-combat/spec.md), [`012`](../012-communication-reports/spec.md), [`024`](../024-player-combat-pvp/spec.md), [`028`](../028-command-center-shelter/spec.md), [`030`](../030-intelligence/spec.md), [`034`](../034-rankings/spec.md), [`044`](../044-world-map-revamp/spec.md), [`045`](../045-movements-revamp/spec.md), [`049`](../049-exploration-sites-events/spec.md), [`050`](../050-relics/spec.md), [`052`](../052-quests-and-achievements/spec.md), [`053`](../053-world-events/spec.md), [`054`](../054-player-profiles/spec.md), [`docs/richness-decisions.md`](../../docs/richness-decisions.md), `CONTEXT.md` |

## Assumptions (confirm on review)

| # | Assumption |
| --- | --- |
| 1 | Shares are **30 % plastic, 15 % mushroom, 20 % plasma**, with no water. These are balance values to playtest. |
| 2 | **Loot before wreckage**: wreckage left behind is not lost (it stays on the cell), while stock left behind goes back to the defender. |
| 3 | **Loot destination fix**: today `applyBattleOutcomes` removes loot from the target's stock without crediting it anywhere. On a city capture this even shrinks the stock the attacker just captured, against 028's « the whole stock goes with the city ». This slice skips loot on city and permanent-outpost captures (`loot_applied` false, so the attacker report no longer shows loot there) and sends loot home with the carriers after field and temporary-outpost wins. The horde of [`053`](../053-world-events/spec.md) is the only deliberate exception: it loots a city without capturing it, and that loot vanishes with the horde. [`050`](../050-relics/spec.md) relic theft on capture does not depend on loot. |
| 4 | After a field or temporary-outpost win with something to carry, **all** surviving carriers leave in the return trip and the combat troops stay. A host that wins while defending a **field stack** hauls nothing. |
| 5 | Haul and « Récupérer » capacity count **units**, like loot, not `resource_transport_weight` (plasma would otherwise weigh 100). |
| 6 | The haul draws from the **whole cell storage** (earlier battles' wreckage included), not only from this battle's wreckage. |
| 7 | « Récupérer » is open to **any explored cell**, including foreign settlements, peacefully and without notifying the owner. Blind pickups (no record) are accepted by the server. Carriers and salvagers only. |
| 8 | **Local pickup** (origin = destination) takes 300 s, needs no return trip and deposits in place. It is the only movement allowed to the origin's own cell. |
| 9 | Spy reveals wreckage only on a successful mission against a valid target (030 is unchanged: spying an empty cell is still `intel:no-valid-target`). An empty field cell is revealed by `explore` (including the expeditions of [`049`](../049-exploration-sites-events/spec.md)), so the 044 cell menu and the 045 matrix offer « Fouiller la case » (`explore`) on **explored empty cells** too (re-exploring = searching for wreckage). |
| 10 | Knowledge records are snapshots: they never update from other players' actions and are deleted only when the player sees the cell empty. |
| 11 | System players haul automatically but never collect. Battles they lose leave wreckage for humans. |
| 12 | The marker is faded after 24 h, and the « Épaves » layer is on by default. |
| 13 | **Visible event wreckage** ([`053`](../053-world-events/spec.md) « Convoi écrasé »): `cell_wreckage` gains `visible` and `world_event_id`; a visible row is shown live to every player who explored the cell (no record needed), « Récupérer » still requires the cell to be explored, emptying the row calls `WorldEventPort.onWreckageEmptied`, and 053 deletes it at the event's end. |

## UI consistency (slice 067)

Wreckage amounts are drawn with resource icons (`ResourceList`) instead of « ▣ ◍ ✦ »; « Restent sur la case (x, y) » and « Récupération en (x, y) » are coordinates links.

## Fog and reconnaissance (slice 064)

« Explored » now means Cartographié: `revealCells` reveals the wreckage of the cells it maps; the wreckage query keeps visible event wreckage on known cells only; the Shadows salvager reveals wreckage only on crossed cells its owner knows. See [`064`](../064-fog-and-reconnaissance/spec.md).

## Halte, redirection et interception (slice 068)

Field encounters leave wreckage: the cargo a winning post cannot carry stays on the cell (water is lost); the post side keeps its loot and haul in its cargo, with no return trip. See [`068`](../068-halt-and-interception/spec.md).

## Occupation, milice et révolte (slice 070)

Raid win: the haul rides home with the survivors. Occupy win: the haul goes into the occupation's tribute stock. See [`070`](../070-occupation/spec.md).
