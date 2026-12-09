import { Factory } from '#app/factory'
import { planMovementRoute } from '#app/command/troop/movement/route'
import { AppService } from '#app/service'
import { revealWreckage } from '#app/command/wreckage/reveal'
import { writeWreckageStorage } from '#app/command/wreckage/storage'
import {
  BattleStack,
  isTroopStack,
} from '#core/combat/type/battle-stack'
import { combatRoleFor } from '#core/combat/troop-combat'
import { DefenseCode } from '#core/defense/constant/code'
import { BattleEntity } from '#core/combat/entity/battle'
import { CombatRole } from '#core/troop/constant/combat-role'
import { TroopService } from '#core/troop/service'
import { TroopCount } from '#core/troop/type'
import {
  NO_WRECKAGE,
  WreckageService
} from '#core/wreckage/service'
import {
  Wreckage,
  WreckageSource
} from '#core/wreckage/type'
import { MovementAction } from '#core/troop/constant/movement-action'
import { MovementEntity } from '#core/troop/movement/entity'
import { TroopEntity } from '#core/troop/entity'
import { id } from '#shared/identification'
import {
  Resource,
  WarehouseCapacity
} from '#shared/resource'

/** Where the winner's haul goes (slice 048). */
export type BattleHaulDelivery =
  /** Deposited into a city or outpost stock on the cell (capture, or the host holding it). */
  | { kind: 'location', cell_id: string, warehouses_capacity: WarehouseCapacity }
  /** Carried home by the attacker's carriers (field stack or temporary outpost win). */
  | { kind: 'return_trip' }

/** Who hauls after the battle, with the free capacity left after loot (units). */
export type BattleHauler = {
  side: 'attacker' | 'defender'
  player_id: string
  free_capacity: number
  delivery: BattleHaulDelivery
}

/** Wreckage outcome of one battle, before it is split per report perspective. */
export type BattleWreckageSettlement = {
  created: Wreckage
  hauled: Wreckage
  hauler: BattleHauler | null
  returned_overflow: Wreckage
  left: Wreckage
}

/** Surviving `carrier` stacks of a side, its own player's only (reinforcement stacks carry `player_id`). */
export function survivingCarriers(stacks: BattleStack[]): TroopCount[] {
  return stacks
    .filter(isTroopStack)
    .filter(stack => !stack.player_id && stack.count > 0 && combatRoleFor(stack.code) === CombatRole.CARRIER)
    .map(stack => ({
      code: stack.code,
      count: stack.count,
    }))
}

/** Free capacity of the host's surviving carriers (reinforcements are combat-only, slice 033). */
export async function hostHaulCapacity({ battle }: {
  battle: BattleEntity
}): Promise<number> {
  const carriers = survivingCarriers(battle.state_json.defender_stacks)
  if (carriers.length === 0) {
    return 0
  }
  const logistics = await AppService.getLogisticsModifier({ player_id: battle.defender_player_id })
  return TroopService.getTotalTransportCapacity({
    troops: carriers,
    carrier_capacity_multiplier: logistics.transport_capacity,
  })
}

/** Human participants of a battle: attacker, host and reinforcement owners (slice 033). */
function participants(battle: BattleEntity): string[] {
  const owners = new Set<string>([
    battle.attacker_player_id,
    battle.defender_player_id,
  ])
  for (const stack of [
    ...battle.state_json.defender_stacks,
    ...battle.state_json.cumulative_defender_losses,
  ]) {
    if (isTroopStack(stack) && stack.player_id) {
      owners.add(stack.player_id)
    }
  }
  return [ ...owners ]
}

/**
 * Steps 3–6 of the battle outcome (slice 048): adds the battle's wreckage to the cell's storage (row-locked), hauls
 * from the whole storage with the winner's free capacity (plasma → plastic → mushroom), deposits a `location` haul
 * up to warehouse capacity (overflow back to the cell), writes the storage and the participants' knowledge records.
 * A `return_trip` haul is left to the caller, which creates the carriers' trip home.
 */
export async function settleBattleWreckage({
  battle,
  attacker_wins,
  regrown_defenses,
  hauler,
  cell_id,
  finished_at,
  spilled_cargo = NO_WRECKAGE,
}: {
  battle: BattleEntity
  attacker_wins: boolean
  regrown_defenses: { code: DefenseCode; count: number }[]
  hauler: BattleHauler | null
  cell_id: string
  finished_at: number
  /** Slice 068: carried goods nobody took (plastic, mushroom, plasma; water is lost), added to the cell before the haul. */
  spilled_cargo?: Wreckage
}): Promise<BattleWreckageSettlement> {
  const repository = Factory.getRepository()

  const created = WreckageService.fromBattle({
    state_json: battle.state_json,
    attacker_wins,
    regrown_defenses,
  })

  const previous = await repository.cell_wreckage.getForUpdate({ cell_id })
  const storage = WreckageService.add(WreckageService.add(previous ?? NO_WRECKAGE, created), spilled_cargo)

  let hauled: Wreckage = { ...NO_WRECKAGE }
  let left: Wreckage = storage
  if (hauler && hauler.free_capacity > 0) {
    const result = WreckageService.haul({
      storage,
      capacity: hauler.free_capacity,
    })
    hauled = result.hauled
    left = result.storage
  }

  let returned_overflow: Wreckage = { ...NO_WRECKAGE }
  if (hauler?.delivery.kind === 'location' && !WreckageService.isEmpty(hauled)) {
    returned_overflow = await depositHaul({
      cell_id: hauler.delivery.cell_id,
      warehouses_capacity: hauler.delivery.warehouses_capacity,
      hauled,
    })
    left = WreckageService.add(left, returned_overflow)
  }

  await writeWreckageStorage({
    cell_id,
    previous,
    amounts: left,
    at: finished_at,
  })

  await revealWreckage({
    player_ids: participants(battle),
    cell_ids: [ cell_id ],
    seen_at: finished_at,
    source: WreckageSource.BATTLE,
  })

  return {
    created,
    hauled,
    hauler: WreckageService.isEmpty(hauled) ? null : hauler,
    returned_overflow,
    left,
  }
}

/** Deposits the haul into the stock up to warehouse capacity; returns the overflow. */
async function depositHaul({
  cell_id,
  warehouses_capacity,
  hauled,
}: {
  cell_id: string
  warehouses_capacity: WarehouseCapacity
  hauled: Wreckage
}): Promise<Wreckage> {
  const repository = Factory.getRepository()
  let stock
  try {
    stock = await repository.resource_stock.getByCellId({ cell_id })
  } catch {
    // No stock on the cell: everything goes back to the storage.
    return hauled
  }
  const {
    stock: updated,
    remaining,
  } = stock.depositUpToCapacity({
    resource: {
      ...hauled,
      water: 0,
    },
    warehouses_capacity,
  })
  await repository.resource_stock.updateOne(updated)
  return {
    plastic: remaining.plastic,
    mushroom: remaining.mushroom,
    plasma: remaining.plasma,
  }
}

/**
 * After a field stack or temporary-outpost win, the attacker's surviving carriers ride home with loot + haul
 * (slice 048): an automatic return trip (`base`, `is_return`) to the attack's origin. It counts toward the movement
 * cap but is never checked against it.
 */
export async function createCarriersReturnTrip({
  attack_movement,
  player_id,
  carriers,
  resources,
  start_at,
}: {
  attack_movement: MovementEntity
  player_id: string
  carriers: TroopCount[]
  resources: Resource
  start_at: number
}): Promise<string> {
  const repository = Factory.getRepository()
  const [
    propulsion_level,
    logistics,
  ] = await Promise.all([
    AppService.getTacticalPropulsionLevel({ player_id }),
    AppService.getLogisticsModifier({ player_id }),
  ])

  // The haul goes home along its own fastest path (slice 055 §4).
  const route = await planMovementRoute({
    origin: attack_movement.destination,
    destination: attack_movement.origin,
    player_id,
  })
  const {
    movement,
    arrive_at,
  } = TroopService.createMovement({
    troops: carriers,
    start_at,
    distance: route.distance,
    path: route.path,
    origin: attack_movement.destination,
    destination: attack_movement.origin,
    player_id,
    action: MovementAction.BASE,
    resources,
    propulsion_level,
    non_combat_speed_multiplier: logistics.non_combat_speed,
    // Storm and mist regions (slice 053).
    duration_multiplier: Factory.getWorldEventService().getMovementDurationMultiplier(attack_movement.destination, attack_movement.origin, start_at),
    is_return: true,
  })

  await repository.movement.create(movement)
  await Promise.all(carriers.map(carrier => repository.troop.create(TroopEntity.create({
    id: id(),
    player_id,
    cell_id: null,
    code: carrier.code,
    count: carrier.count,
    movement_id: movement.id,
  }))))

  await Factory.getJobQueue().scheduleTroopMovementFinish({
    player_id,
    movement_id: movement.id,
    execute_at: arrive_at,
  })

  return movement.id
}
