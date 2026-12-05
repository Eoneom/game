import { Factory } from '#adapter/factory'
import { createBattleReports } from '#app/command/communication/report/create-battle'
import {
  BattleHauler,
  createCarriersReturnTrip,
  hostHaulCapacity,
  settleBattleWreckage,
  survivingCarriers,
} from '#app/command/wreckage/battle'
import { AppService } from '#app/service'
import { ProductionService } from '#app/service/production'
import { runCommand } from '#command/run'
import { combat_loot_ratio } from '#core/combat/constant/loot'
import { combatRoleFor } from '#core/combat/troop-combat'
import { BuildingCode } from '#core/building/constant/code'
import { BuildingService } from '#core/building/service'
import { BattleEntity } from '#core/combat/entity/battle'
import {
  BattleStack,
  isDefenseStack,
  isMilitiaStack,
  isTroopStack,
  TroopBattleStack
} from '#core/combat/type/battle-stack'
import type { ReportBattleOccupation } from '#core/combat/type/report-battle-metadata'
import { BattleTargetKind } from '#core/combat/value/battle-target-kind'
import { BattleWinner } from '#core/combat/value/battle-winner'
import { CombatStrategy } from '#core/combat/value/combat-strategy'
import { DefenseCode } from '#core/defense/constant/code'
import { DefenseService } from '#core/defense/service'
import { militaryCredits } from '#core/ranking/military'
import { battleObjectiveDeltas } from '#core/objective/counter'
import {
  type AttackMode,
  DEFAULT_ATTACK_MODE,
} from '#core/occupation/constant'
import type { Occupation } from '#core/occupation/entity'
import {
  BattleRecordDelta,
  battleRecordDeltas,
  isAttackerWin
} from '#core/player/battle-record'
import { OutpostType } from '#core/outpost/constant/type'
import { ResourceStockEntity } from '#core/resources/resource-stock/entity'
import { CombatRole } from '#core/troop/constant/combat-role'
import { TroopEntity } from '#core/troop/entity'
import { TroopService } from '#core/troop/service'
import { FieldPostService } from '#core/troop/post/service'
import type { TroopCount } from '#core/troop/type'
import { Resource } from '#shared/resource'
import { id } from '#shared/identification'
import { RelicModifiers } from '#core/relic/modifiers'
import type { RelicCaptureResult } from '#app/port/relic'
import type { SettlementRef } from '#app/port/repository/occupation'
import { afterSettlementBattle } from '#app/command/occupation/battle'
import {
  hordeReportTag,
  recordHordeBattle,
} from '#app/command/world-event/horde'

export type BattleOutcomeFlags = {
  occupied: boolean
  destroyed_temp_outpost: boolean
  loot_applied: boolean
  attacker_retreated: boolean
  /** Slice 070: the attack mode and what the battle did to an occupation. */
  occupation?: ReportBattleOccupation
}

function troopStacks(stacks: BattleStack[]): TroopBattleStack[] {
  return stacks.filter(isTroopStack)
}

/**
 * Troop survivors become troop rows again; defense survivors stay in their `defense` rows.
 * Reinforcement stacks go back to their owner (`stack.player_id`, slice 033), the others to `player_id`.
 */
function toEntities({
  stacks,
  player_id,
  cell_id,
}: {
  stacks: BattleStack[]
  player_id: string
  cell_id: string
}): TroopEntity[] {
  return troopStacks(stacks)
    .filter(s => s.count > 0)
    .map(s => TroopEntity.create({
      id: id(),
      player_id: s.player_id ?? player_id,
      cell_id,
      code: s.code,
      count: s.count,
      movement_id: null,
    }))
}

const ownerCodeKey = (player_id: string, code: string): string => `${player_id}:${code}`

/** Surviving troop counts per owner and code (reinforcement stacks carry their owner, slice 033). */
function survivorsByOwner(stacks: BattleStack[], player_id: string): Map<string, number> {
  const left = new Map<string, number>()
  for (const stack of troopStacks(stacks)) {
    if (stack.count <= 0) {
      continue
    }
    const k = ownerCodeKey(stack.player_id ?? player_id, stack.code)
    left.set(k, (left.get(k) ?? 0) + stack.count)
  }
  return left
}

/** Owners of a side's troop stacks and loss lines: `player_id` and every tagged owner. */
function sideOwners(lines: BattleStack[], player_id: string): Set<string> {
  const owners = new Set<string>([ player_id ])
  for (const line of lines) {
    if (isTroopStack(line) && line.player_id) {
      owners.add(line.player_id)
    }
  }
  return owners
}

/**
 * The defender rows of a settlement rewritten in place from the battle's survivors (slice 070): the ids stay (a
 * recruitment in progress points at its row), the owner's empty rows stay (the roster recruitment reads), other
 * players' empty rows go. Rows of players who did not fight are untouched.
 */
function rewriteSettlementRows({
  rows,
  survivors,
  owner_player_id,
}: {
  rows: TroopEntity[]
  survivors: Map<string, number>
  owner_player_id: string
}): { updates: TroopEntity[], deletes: string[] } {
  const left = new Map(survivors)
  const updates: TroopEntity[] = []
  const deletes: string[] = []
  for (const row of rows) {
    const k = ownerCodeKey(row.player_id, row.code)
    const keep = Math.min(row.count, left.get(k) ?? 0)
    left.set(k, (left.get(k) ?? 0) - keep)
    if (keep === row.count) {
      continue
    }
    if (keep <= 0 && row.player_id !== owner_player_id) {
      deletes.push(row.id)
      continue
    }
    updates.push(TroopEntity.create({
      ...row,
      count: keep,
    }))
  }
  return {
    updates,
    deletes,
  }
}

const NO_SHELTER: Resource = {
  plastic: 0,
  mushroom: 0,
  plasma: 0,
  water: 0,
}

const total = (resource: Resource): number => resource.plastic + resource.mushroom + resource.plasma + resource.water

/**
 * Carriers take `floor(max(0, stock − sheltered) × ratio)` of each resource, plastic → mushroom → plasma → water
 * (slice 035), until their capacity runs out. Only city targets have a shelter (slice 028).
 * Capacity counts units, not transport weight, as for plasma.
 */
function lootFromStock(stock: ResourceStockEntity, capacity: number, sheltered: Resource = NO_SHELTER): {
  loot: Resource
  stock: ResourceStockEntity
} {
  let remaining = capacity
  const loot: Resource = { ...NO_SHELTER }
  const keys = [
    'plastic',
    'mushroom',
    'plasma',
    'water',
  ] as const
  const next = {
    plastic: stock.plastic,
    mushroom: stock.mushroom,
    plasma: stock.plasma,
    water: stock.water,
  }

  for (const key of keys) {
    const unsheltered = Math.max(0, next[key] - sheltered[key])
    const lootable = Math.floor(unsheltered * combat_loot_ratio[key])
    const transfer = Math.min(lootable, remaining)
    loot[key] = transfer
    next[key] -= transfer
    remaining -= transfer
  }

  return {
    loot,
    stock: ResourceStockEntity.create({
      id: stock.id,
      cell_id: stock.cell_id,
      plastic: next.plastic,
      mushroom: next.mushroom,
      plasma: next.plasma,
      water: next.water,
      last_plastic_gather: stock.last_plastic_gather,
      last_mushroom_gather: stock.last_mushroom_gather,
      last_plasma_gather: stock.last_plasma_gather,
      last_water_gather: stock.last_water_gather,
    }),
  }
}

/** What the target city's `underground_shelter` protects; outposts and field stacks have none. */
async function shelterCapacityOfTarget(battle: BattleEntity, owner_player_id: string): Promise<Resource> {
  if (battle.target_kind !== BattleTargetKind.CITY || !battle.target_id) {
    return NO_SHELTER
  }
  const level = await Factory.getRepository().building.getLevel({
    city_id: battle.target_id,
    code: BuildingCode.UNDERGROUND_SHELTER,
  })
  const sheltered = BuildingService.getShelteredResources({ level })
  // Relic `loot_shelter_multiplier` of the target city (slice 050).
  const relic = RelicModifiers.lootShelter(await AppService.getRelicEffects({ player_id: owner_player_id }), battle.target_id)
  return relic === 1
    ? sheltered
    : {
      plastic: Math.floor(sheltered.plastic * relic),
      mushroom: Math.floor(sheltered.mushroom * relic),
      plasma: Math.floor(sheltered.plasma * relic),
      water: Math.floor(sheltered.water * relic),
    }
}

/** Loot from the cell's stock with `capacity` (shelter of a city target); `null` when nothing is taken. */
async function lootTarget({
  battle,
  cell_id,
  capacity,
  owner_player_id,
}: {
  battle: BattleEntity
  cell_id: string
  capacity: number
  owner_player_id: string
}): Promise<{ loot: Resource, sheltered: Resource, stock: ResourceStockEntity } | null> {
  if (capacity <= 0) {
    return null
  }
  try {
    const stock = await Factory.getRepository().resource_stock.getByCellId({ cell_id })
    const city_sheltered = await shelterCapacityOfTarget(battle, owner_player_id)
    const result = lootFromStock(stock, capacity, city_sheltered)
    if (total(result.loot) <= 0) {
      return null
    }
    return {
      loot: result.loot,
      sheltered: {
        plastic: Math.min(stock.plastic, city_sheltered.plastic),
        mushroom: Math.min(stock.mushroom, city_sheltered.mushroom),
        plasma: Math.min(stock.plasma, city_sheltered.plasma),
        water: Math.min(stock.water, city_sheltered.water),
      },
      stock: result.stock,
    }
  } catch {
    // no warehouse stock
    return null
  }
}

/**
 * Credits `player.military_value` (slice 034) in the outcome transaction: the attacker with every defender loss,
 * the host and reinforcement owners with the attacker's losses split by raw attack. System players are skipped.
 */
export async function creditMilitaryValue({
  battle,
  attacker_wins,
  horde = false,
  survivors_kept = false,
}: {
  battle: BattleEntity
  attacker_wins: boolean
  /** A horde win (slice 053) destroys nothing more: only the combat losses count. */
  horde?: boolean
  /** The defender's survivors stay (a city or a permanent outpost, a revolt, slice 070): only the losses count. */
  survivors_kept?: boolean
}): Promise<void> {
  const repository = Factory.getRepository()
  const credits = militaryCredits({
    attacker_player_id: battle.attacker_player_id,
    defender_player_id: battle.defender_player_id,
    state_json: battle.state_json,
    // On an attacker win against a field stack or a camp, whatever still stands on the defender side is destroyed.
    destroyed_defender_stacks: attacker_wins && !horde && !survivors_kept ? battle.state_json.defender_stacks : [],
  })
  if (credits.length === 0) {
    return
  }

  const players = await repository.player.listByIds(credits.map(credit => credit.player_id))
  const human_ids = new Set(players.filter(player => !player.system_controlled).map(player => player.id))
  for (const credit of credits) {
    if (human_ids.has(credit.player_id)) {
      await repository.player.addMilitaryValue(credit)
    }
  }
}

/**
 * Adds the battle to every participant's battle record (slice 054), system players included, in the outcome
 * transaction right after the military credit. The record is the single source of battle statistics (slice 052
 * reads it); wreckage changes no counter.
 */
export async function recordBattleStats({
  battle,
  attacker_wins,
  occupied,
  loot,
  horde = false,
  survivors_kept = false,
}: {
  battle: BattleEntity
  attacker_wins: boolean
  /** The battle started an occupation (slice 070). */
  occupied: boolean
  loot: Resource
  /** A horde win (slice 053) destroys nothing more: only the combat losses count. */
  horde?: boolean
  /** The defender's survivors stay (slice 070): only the losses count. */
  survivors_kept?: boolean
}): Promise<BattleRecordDelta[]> {
  const deltas = battleRecordDeltas({
    battle,
    attacker_wins,
    occupied,
    // On an attacker win against a field stack or a camp, whatever still stands on the defender side is destroyed (as
    // the credit).
    destroyed_defender_stacks: attacker_wins && !horde && !survivors_kept ? battle.state_json.defender_stacks : [],
    loot,
  })
  await Factory.getRepository().player_battle_record.applyDeltas(deltas)
  return deltas
}

/** One `ObjectiveRecorder.notify` per participant with its battle record deltas (system players are skipped there). */
export async function notifyBattleObjectives(deltas: BattleRecordDelta[]): Promise<void> {
  const recorder = Factory.getObjectiveRecorder()
  for (const delta of deltas) {
    await recorder.notify({
      player_id: delta.player_id,
      deltas: battleObjectiveDeltas(delta),
    })
  }
}

/** Warehouse capacity of the battle's city, or of an outpost owned by `owner_player_id`. */
async function locationWarehouses({
  battle,
  owner_player_id,
}: {
  battle: BattleEntity
  owner_player_id: string
}) {
  return battle.target_kind === BattleTargetKind.CITY && battle.target_id
    ? ProductionService.getCityWarehousesCapacity({ city_id: battle.target_id })
    : ProductionService.getOutpostWarehousesCapacity({ player_id: owner_player_id })
}

/**
 * The host's haul (slice 048) when it holds its city or outpost: into the place's stock with its surviving carriers.
 * A garrison holding an occupied place (slice 070) hauls nothing.
 */
async function hostHauler({
  battle,
  winner,
  holds_location,
  cell_id,
}: {
  battle: BattleEntity
  winner: BattleWinner
  holds_location: boolean
  cell_id: string
}): Promise<BattleHauler | null> {
  if (winner !== BattleWinner.DEFENDER || !holds_location || !battle.target_id) {
    return null
  }
  const free_capacity = await hostHaulCapacity({ battle })
  if (free_capacity <= 0) {
    return null
  }
  return {
    side: 'defender',
    player_id: battle.defender_player_id,
    free_capacity,
    delivery: {
      kind: 'location',
      cell_id,
      warehouses_capacity: await locationWarehouses({
        battle,
        owner_player_id: battle.defender_player_id,
      }),
    },
  }
}

export type ApplyBattleOutcomesResult = {
  attacker_player_id: string
  defender_player_id: string
  attacker_report_id: string
  defender_report_id: string
  /** One `reinforcement` perspective report per reinforcement owner (slice 033). */
  reinforcement_reports: { player_id: string; report_id: string }[]
  /** What the battle added to each participant's battle record (slice 054). */
  battle_record_deltas: BattleRecordDelta[]
}

/** Every surviving troop stack of the side's own player (reinforcement stacks carry `player_id`). */
const ownSurvivors = (stacks: BattleStack[]): TroopCount[] => troopStacks(stacks)
  .filter(stack => !stack.player_id && stack.count > 0)
  .map(stack => ({
    code: stack.code,
    count: stack.count,
  }))

/**
 * Outcomes of an attack (024), with slice 070's matrix for cities and permanent outposts: nothing changes hands.
 * - The defender's survivors stay (non-combat units of the owner, unarmed defenses); allied non-combat survivors go
 *   home; losses apply as fought; the militia's losses are written back.
 * - « Piller » win: loot (shelter), haul, and every attacker survivor goes home with both.
 * - « Occuper » win: the survivors stay as the occupation garrison, the haul goes into the tribute stock.
 * - A battle against an occupation garrison (a third faction): the garrison alone fought; « Occuper » takes the
 *   occupation over, « Piller » loots the place and frees it.
 * Field stacks and temporary camps keep 024's outcomes.
 */
export async function applyBattleOutcomes({
  battle_id,
  winner,
  finished_at,
}: {
  battle_id: string
  winner: BattleWinner
  finished_at: number
}): Promise<ApplyBattleOutcomesResult> {
  return runCommand('combat:apply-outcomes', async () => {
    const repository = Factory.getRepository()
    const occupation_port = Factory.getOccupationPort()
    const battle = await repository.battle.getById(battle_id)
    const movement = await repository.movement.getById(battle.movement_id)
    const origin_cell = await repository.cell.getCell({ coordinates: movement.origin })
    const destination_cell = await repository.cell.getCell({ coordinates: movement.destination })

    // Horde battle of a world event (slice 053): never occupies, survivors and loot vanish, no haul, no Harrow report.
    const horde_event_id = battle.world_event_id || movement.world_event_id || null
    const horde = horde_event_id !== null

    const outcome: BattleOutcomeFlags = {
      occupied: false,
      destroyed_temp_outpost: false,
      loot_applied: false,
      attacker_retreated: false,
    }
    let loot: Resource = { ...NO_SHELTER }
    let sheltered: Resource = { ...NO_SHELTER }

    const troop_deletes: string[] = []
    const troop_updates: TroopEntity[] = []
    let stock_update: ResourceStockEntity | null = null

    const attacker_stacks = battle.state_json.attacker_stacks
    const defender_stacks = battle.state_json.defender_stacks

    const attacker_wins = isAttackerWin({
      winner,
      attacker_stacks
    })
    const retreat_attackers =
      winner === BattleWinner.DEFENDER
      || (winner === BattleWinner.DRAW && attacker_stacks.some(s => s.count > 0))

    const target_outpost = battle.target_kind === BattleTargetKind.OUTPOST && battle.target_id
      ? await repository.outpost.getById(battle.target_id)
      : null
    // Slice 070: a city or a permanent outpost is never taken.
    const settlement: SettlementRef | null = battle.target_kind === BattleTargetKind.CITY && battle.target_id
      ? {
        kind: 'city',
        id: battle.target_id,
      }
      : target_outpost && target_outpost.type !== OutpostType.TEMPORARY
        ? {
          kind: 'outpost',
          id: target_outpost.id,
        }
        : null
    const owner_player_id = battle.target_kind === BattleTargetKind.CITY && battle.target_id
      ? (await repository.city.get(battle.target_id)).player_id
      : target_outpost?.player_id ?? battle.defender_player_id
    // A battle against an occupation garrison (a third faction, or a horde, slice 070 §5.4).
    const garrison_occupation: Occupation | null = battle.state_json.occupation_id
      ? await repository.occupation.findByIdForUpdate(battle.state_json.occupation_id).then(found => found && found.ended_at === null ? found : null)
      : null

    const movement_troops = await repository.troop.listByMovement({ movement_id: battle.movement_id })
    troop_deletes.push(...movement_troops.map(t => t.id))

    let attacker_capacity = 0
    let relic_capture: RelicCaptureResult | null = null
    // Slice 068: goods a beaten post carried that nobody took (wreckage; water lost).
    let spilled_cargo: Resource = { ...NO_SHELTER }
    // Slice 070: the attack mode of a won attack on a settlement, the attacker survivors going home, the occupation.
    let mode: AttackMode | null = null
    let survivors_home: TroopCount[] = []
    let occupation_block: ReportBattleOccupation | null = null
    let reinforcement_home: string[] = []

    if (settlement) {
      // Only the rows that fought are rewritten, in place: the defender host (or the garrison) and its reinforcements.
      const on_cell = (await repository.troop.listAllInCell({ cell_id: destination_cell.id }))
        .filter(troop => troop.movement_id === null)
      const fighters = sideOwners([
        ...defender_stacks,
        ...battle.state_json.cumulative_defender_losses,
      ], battle.defender_player_id)
      const defender_rows = on_cell.filter(troop => fighters.has(troop.player_id))
      const rewrite = rewriteSettlementRows({
        rows: defender_rows,
        survivors: survivorsByOwner(defender_stacks, battle.defender_player_id),
        owner_player_id,
      })
      troop_deletes.push(...rewrite.deletes)
      troop_updates.push(...rewrite.updates)

      // The militia's losses (§1.3): written back, it regrows from there.
      if (battle.state_json.militia_start !== undefined && !garrison_occupation) {
        const militia_left = defender_stacks.filter(isMilitiaStack).reduce((sum, stack) => sum + stack.count, 0)
        if (militia_left < battle.state_json.militia_start) {
          await repository.occupation.saveMilitia({
            ...settlement,
            state: {
              count: militia_left,
              updated_at: finished_at,
            },
          })
        }
      }

      if (attacker_wins && !horde) {
        // Allied non-combat survivors go home (§2.2); a beaten garrison's carriers go with the occupation's end.
        if (!garrison_occupation) {
          reinforcement_home = [ ...fighters ].filter(player_id => player_id !== owner_player_id && player_id !== battle.defender_player_id)
        }
        mode = movement.attack_mode ?? DEFAULT_ATTACK_MODE
        if (mode === 'occupy' && !garrison_occupation && await occupation_port.isImmune(settlement, finished_at)) {
          mode = 'raid'
          occupation_block = {
            mode: 'occupy',
            raid_reason: 'immune',
          }
        }
        const carriers = troopStacks(attacker_stacks).filter(s => s.count > 0 && !s.player_id && combatRoleFor(s.code) === CombatRole.CARRIER)
        // Faction logistics bonus of the attacker's carriers (slice 039).
        const logistics = await AppService.getLogisticsModifier({ player_id: battle.attacker_player_id })
        attacker_capacity = TroopService.getTotalTransportCapacity({
          troops: carriers,
          carrier_capacity_multiplier: logistics.transport_capacity,
        })
        if (mode === 'raid') {
          const looted = await lootTarget({
            battle,
            cell_id: destination_cell.id,
            capacity: attacker_capacity,
            owner_player_id,
          })
          if (looted) {
            loot = looted.loot
            sheltered = looted.sheltered
            stock_update = looted.stock
            outcome.loot_applied = true
          }
          survivors_home = ownSurvivors(attacker_stacks)
          occupation_block = {
            ...(occupation_block ?? { mode: 'raid' }),
            survivors_home: true,
          }
        } else {
          troop_updates.push(...toEntities({
            stacks: attacker_stacks,
            player_id: battle.attacker_player_id,
            cell_id: destination_cell.id,
          }))
          outcome.occupied = true
          occupation_block = {
            mode: 'occupy',
            started: true,
          }
          if (settlement.kind === 'city' && !garrison_occupation) {
            // Relic theft roll at the start of an occupation (slice 050), carriers included.
            relic_capture = await Factory.getRelicPort().captureCity({
              city_id: settlement.id,
              city_coordinates: destination_cell.coordinates,
              attacker_player_id: battle.attacker_player_id,
              defender_player_id: owner_player_id,
              attacker_has_carrier: carriers.length > 0,
              at: finished_at,
            })
          }
        }
      } else if (attacker_wins && horde) {
        // The horde's survivors vanish after taking the loot (credited to no one).
        const carts = troopStacks(attacker_stacks).filter(s => s.count > 0 && combatRoleFor(s.code) === CombatRole.CARRIER)
        const looted = await lootTarget({
          battle,
          cell_id: destination_cell.id,
          capacity: TroopService.getTotalTransportCapacity({ troops: carts }),
          owner_player_id,
        })
        if (looted) {
          loot = looted.loot
          sheltered = looted.sheltered
          stock_update = looted.stock
          outcome.loot_applied = true
        }
      } else if (retreat_attackers) {
        // Horde survivors vanish instead of retreating (slice 053).
        if (!horde) {
          troop_updates.push(...toEntities({
            stacks: attacker_stacks,
            player_id: battle.attacker_player_id,
            cell_id: origin_cell.id,
          }))
        }
        outcome.attacker_retreated = true
      }
    } else {
      // Field stack or temporary camp (024, unchanged): every troop on the cell is rewritten from the battle state.
      const on_cell = await repository.troop.listAllInCell({ cell_id: destination_cell.id })
      troop_deletes.push(...on_cell.map(t => t.id))

      if (attacker_wins && horde) {
        troop_updates.push(...toEntities({
          stacks: defender_stacks,
          player_id: battle.defender_player_id,
          cell_id: destination_cell.id,
        }))
        const carts = troopStacks(attacker_stacks).filter(s => s.count > 0 && combatRoleFor(s.code) === CombatRole.CARRIER)
        const looted = await lootTarget({
          battle,
          cell_id: destination_cell.id,
          capacity: TroopService.getTotalTransportCapacity({ troops: carts }),
          owner_player_id,
        })
        if (looted) {
          loot = looted.loot
          sheltered = looted.sheltered
          stock_update = looted.stock
          outcome.loot_applied = true
        }
      } else if (attacker_wins) {
        troop_updates.push(...toEntities({
          stacks: attacker_stacks,
          player_id: battle.attacker_player_id,
          cell_id: destination_cell.id,
        }))
        outcome.occupied = true

        const carriers = troopStacks(attacker_stacks).filter(s => s.count > 0 && combatRoleFor(s.code) === CombatRole.CARRIER)
        // Faction logistics bonus of the attacker's carriers (slice 039).
        const logistics = await AppService.getLogisticsModifier({ player_id: battle.attacker_player_id })
        attacker_capacity = TroopService.getTotalTransportCapacity({
          troops: carriers,
          carrier_capacity_multiplier: logistics.transport_capacity,
        })
        // Slice 068: a beaten post's cargo is not a stock: 100 % up to capacity, the rest is wreckage (water lost).
        const beaten_post = battle.target_kind === BattleTargetKind.FIELD
          ? await Factory.getFogPort().postAt({
            player_id: battle.defender_player_id,
            coordinates: destination_cell.coordinates,
          })
          : null
        if (beaten_post && FieldPostService.hasCargo(beaten_post.cargo)) {
          const looted = FieldPostService.lootCargo(beaten_post.cargo, attacker_capacity)
          loot = looted.loot
          spilled_cargo = looted.left
          outcome.loot_applied = total(loot) > 0
        } else {
          // Loot travels home with the carriers after a field stack or temporary-outpost win (slice 048).
          const looted = await lootTarget({
            battle,
            cell_id: destination_cell.id,
            capacity: attacker_capacity,
            owner_player_id,
          })
          if (looted) {
            loot = looted.loot
            sheltered = looted.sheltered
            stock_update = looted.stock
            outcome.loot_applied = true
          }
        }

        if (target_outpost) {
          await repository.outpost.delete(target_outpost.id)
          outcome.destroyed_temp_outpost = true
        }
      } else if (retreat_attackers) {
        // Horde survivors vanish instead of retreating (slice 053).
        if (!horde) {
          troop_updates.push(...toEntities({
            stacks: attacker_stacks,
            player_id: battle.attacker_player_id,
            cell_id: origin_cell.id,
          }))
        }
        outcome.attacker_retreated = true
        troop_updates.push(...toEntities({
          stacks: defender_stacks,
          player_id: battle.defender_player_id,
          cell_id: destination_cell.id,
        }))
      } else {
        troop_updates.push(...toEntities({
          stacks: defender_stacks,
          player_id: battle.defender_player_id,
          cell_id: destination_cell.id,
        }))
      }
    }

    const regrown_defenses: { code: DefenseCode; count: number }[] = []
    if (battle.target_kind === BattleTargetKind.CITY && battle.target_id && !garrison_occupation) {
      // Surviving defenses stay whatever the result (slice 070); lost units are removed (units built meanwhile are
      // kept). Mycelium walls grow back only when the defender held (slice 036).
      const city_id = battle.target_id
      const defender_held = winner === BattleWinner.DEFENDER || winner === BattleWinner.DRAW
      const defense_losses = battle.state_json.cumulative_defender_losses.filter(isDefenseStack)
      await Promise.all(defense_losses.map(line => {
        const regrown = DefenseService.getRegrowth({
          code: line.code,
          destroyed: line.count,
          defender_held,
        })
        if (regrown > 0) {
          regrown_defenses.push({
            code: line.code,
            count: regrown,
          })
        }
        return repository.defense.removeCount({
          city_id,
          code: line.code,
          count: line.count - regrown,
        })
      }))
      // Slice 056: losses remembered for « Réparation », a Gardien's Atelier de réparation restores its share.
      if (!horde) {
        const lost: Partial<Record<DefenseCode, number>> = {}
        for (const line of defense_losses) {
          lost[line.code] = (lost[line.code] ?? 0) + line.count
        }
        await Factory.getGuildPort().onDefensesLost({
          player_id: battle.defender_player_id,
          city_id,
          lost,
          at: finished_at,
        })
      }
    }

    const finished_battle = battle.finish({
      winner,
      state_json: battle.state_json,
      finished_at,
    })

    // Battle wreckage (slice 048): the winner hauls with the capacity left after loot; the rest stays on the cell.
    // A horde hauls nothing and the host's haul still applies when it holds (slice 053). An attacker's haul rides
    // home (raid, field stack, camp) or goes into the tribute stock (occupation, slice 070).
    const attacker_free_capacity = attacker_capacity - total(loot)
    const holds_location = !garrison_occupation && (battle.target_kind === BattleTargetKind.CITY
      || (battle.target_kind === BattleTargetKind.OUTPOST && target_outpost !== null))
    const hauler: BattleHauler | null = horde && attacker_wins
      ? null
      : attacker_wins
        ? attacker_free_capacity > 0
          ? {
            side: 'attacker',
            player_id: battle.attacker_player_id,
            free_capacity: attacker_free_capacity,
            delivery: { kind: 'return_trip' },
          }
          : null
        : await hostHauler({
          battle,
          winner,
          holds_location,
          cell_id: destination_cell.id,
        })
    const wreckage = await settleBattleWreckage({
      battle,
      // A settlement's survivors stay: only the losses leave wreckage (slice 070).
      attacker_wins: attacker_wins && !settlement,
      regrown_defenses,
      hauler,
      cell_id: destination_cell.id,
      finished_at,
      spilled_cargo: {
        plastic: spilled_cargo.plastic,
        mushroom: spilled_cargo.mushroom,
        plasma: spilled_cargo.plasma,
      },
    })

    // A raid takes every survivor home with loot and haul (slice 070); a field stack or camp win sends its carriers
    // home with loot and haul while the combat troops stay on the cell (slice 048).
    const trip_cargo: Resource = {
      plastic: loot.plastic + wreckage.hauled.plastic,
      mushroom: loot.mushroom + wreckage.hauled.mushroom,
      plasma: loot.plasma + wreckage.hauled.plasma,
      water: loot.water,
    }
    const field_carriers = attacker_wins && !settlement && !horde ? survivingCarriers(attacker_stacks) : []
    const trip_troops = mode === 'raid'
      ? survivors_home
      : field_carriers.length > 0 && total(trip_cargo) > 0 ? field_carriers : []
    if (trip_troops.length > 0 && mode !== 'raid') {
      const carrier_codes = new Set(trip_troops.map(carrier => carrier.code))
      for (let index = troop_updates.length - 1; index >= 0; index--) {
        const troop = troop_updates[index]
        if (troop.player_id === battle.attacker_player_id && carrier_codes.has(troop.code)) {
          troop_updates.splice(index, 1)
        }
      }
    }
    const occupation_tribute: Resource = mode === 'occupy'
      ? {
        plastic: wreckage.hauled.plastic,
        mushroom: wreckage.hauled.mushroom,
        plasma: wreckage.hauled.plasma,
        water: 0,
      }
      : { ...NO_SHELTER }

    await repository.battle.update(finished_battle)
    await repository.movement.delete(battle.movement_id)
    await creditMilitaryValue({
      battle: finished_battle,
      attacker_wins,
      horde,
      survivors_kept: settlement !== null,
    })
    const battle_record_deltas = await recordBattleStats({
      battle: finished_battle,
      attacker_wins,
      occupied: mode === 'occupy',
      // The horde's loot belongs to no one (slice 053).
      loot: horde ? { ...NO_SHELTER } : loot,
      horde,
      survivors_kept: settlement !== null,
    })
    // Slice 052: battle counts live in the record; the recorder only asks for an evaluation after the commit.
    await notifyBattleObjectives(battle_record_deltas)
    // « Raid commandé » (slice 056): a victorious attack on the job's target city.
    if (!horde) {
      await Factory.getGuildPort().onAttackFinished({
        player_id: battle.attacker_player_id,
        target_city_id: battle.target_kind === BattleTargetKind.CITY ? battle.target_id : null,
        winner: attacker_wins ? BattleWinner.ATTACKER : winner,
        at: finished_at,
      })
    }
    if (horde && horde_event_id) {
      await recordHordeBattle({
        world_event_id: horde_event_id,
        battle: finished_battle,
        attacker_wins,
      })
    }

    const promises: Promise<unknown>[] = [
      ...troop_deletes.map(tid => repository.troop.delete(tid)),
      ...troop_updates.map(t => repository.troop.updateOne(t, { upsert: true })),
    ]
    if (stock_update) {
      promises.push(repository.resource_stock.updateOne(stock_update))
    }
    await Promise.all(promises)

    // Slice 061: carriers lost at a route origin leave their routes.
    await Factory.getResourceRoutePort().onSettlementBattle({
      cell_id: destination_cell.id,
      defender_player_id: battle.defender_player_id,
      at: finished_at,
    })

    // Slice 060: a battle an outpost did not win pauses its work (an occupation pauses it too).
    if (settlement && !garrison_occupation) {
      await Factory.getTerraformPort().onSettlementBattle({
        target: settlement,
        defender_player_id: owner_player_id,
        defender_held: winner === BattleWinner.DEFENDER,
        at: finished_at,
      })
    }

    // Slice 064: the defender maps the attacker's origin, a destroyed camp ends its vision, a wiped post ends.
    await Factory.getFogPort().onBattleFinished({
      attacker_player_id: battle.attacker_player_id,
      defender_player_id: battle.defender_player_id,
      origin: movement.origin,
      destination: destination_cell.coordinates,
      destination_cell_id: destination_cell.id,
      target_kind: battle.target_kind,
      destroyed_outpost: outcome.destroyed_temp_outpost,
      at: finished_at,
    })

    const return_movement_id = trip_troops.length > 0
      ? await createCarriersReturnTrip({
        attack_movement: movement,
        player_id: battle.attacker_player_id,
        carriers: trip_troops,
        resources: trip_cargo,
        start_at: finished_at,
      })
      : null

    // Slice 068 §4.2: occupation survivors on a field cell become a halt post; an attack from a post retreats into it.
    if (!horde && outcome.occupied && !settlement) {
      await Factory.getFieldPort().settleFieldStack({
        player_id: battle.attacker_player_id,
        coordinates: destination_cell.coordinates,
        at: finished_at,
      })
    }
    if (!horde && outcome.attacker_retreated) {
      await Factory.getFieldPort().settleFieldStack({
        player_id: battle.attacker_player_id,
        coordinates: movement.origin,
        at: finished_at,
      })
    }

    // Slice 070: allied non-combat survivors of a lost place go home; the occupation starts, passes on or ends.
    if (settlement && (reinforcement_home.length > 0 || garrison_occupation || mode === 'occupy' || (attacker_wins && horde))) {
      const block = await afterSettlementBattle({
        settlement,
        reinforcement_home,
        garrison_occupation,
        attacker_wins,
        horde,
        mode,
        attacker_player_id: battle.attacker_player_id,
        combat_strategy: movement.combat_strategy ?? battle.attacker_strategy ?? CombatStrategy.BALANCED,
        tribute: occupation_tribute,
        battle_id: battle.id,
        at: finished_at,
      })
      if (Object.keys(block).length > 0) {
        occupation_block = {
          ...(occupation_block ?? { mode }),
          ...block,
        }
      }
    }
    if (settlement && !occupation_block && !horde && !garrison_occupation && movement.attack_mode) {
      occupation_block = { mode: movement.attack_mode }
    }
    if (occupation_block) {
      outcome.occupation = occupation_block
    }

    const {
      attacker_report_id,
      defender_report_id,
      reinforcement_reports,
    } = await createBattleReports({
      battle: finished_battle,
      movement,
      outcome,
      loot,
      sheltered,
      regrown_defenses,
      wreckage: {
        ...wreckage,
        return_movement_id,
      },
      relics: relic_capture?.entries ?? [],
      horde: horde && horde_event_id ? await hordeReportTag(horde_event_id, finished_at) : undefined,
      finished_at,
    })
    if (relic_capture && relic_capture.entries.length > 0) {
      await Factory.getRelicPort().writeCaptureReports({
        capture: relic_capture,
        attacker_report_id,
        defender_report_id,
        at: finished_at,
      })
    }

    return {
      attacker_player_id: battle.attacker_player_id,
      defender_player_id: battle.defender_player_id,
      attacker_report_id,
      defender_report_id,
      reinforcement_reports,
      battle_record_deltas,
    }
  })
}
