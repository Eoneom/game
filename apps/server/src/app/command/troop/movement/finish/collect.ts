import assert from 'assert'
import { isKnownTo } from '#app/port/fog'
import { Factory } from '#adapter/factory'
import { AppService } from '#app/service'
import {
  createReturnBaseTrip,
  resolveOwnedDepositTarget
} from '#app/command/troop/movement/shared'
import { revealWreckage } from '#app/command/wreckage/reveal'
import { writeWreckageStorage } from '#app/command/wreckage/storage'
import { runCommand } from '#command/run'
import { ReportFactory } from '#core/communication/report/factory'
import { ReportType } from '#core/communication/value/report-type'
import { MovementAction } from '#core/troop/constant/movement-action'
import { TroopError } from '#core/troop/error'
import { MovementEntity } from '#core/troop/movement/entity'
import { TroopService } from '#core/troop/service'
import {
  NO_WRECKAGE,
  WreckageService
} from '#core/wreckage/service'
import {
  Wreckage,
  WreckageSource
} from '#core/wreckage/type'
import { CellEntity } from '#core/world/cell/entity'
import { Resource } from '#shared/resource'
import { SCAVENGER_COLLECT_CAPACITY } from '#core/guild/constant/rules'
import { TroopCode } from '#core/troop/constant/code'
import { decodePath } from '#core/world/path/encoding'

interface FinishTroopCollectMovementParams {
  player_id: string
  movement_id: string
  arrived_at: number
}

/** A remote pickup returns home; a local pickup (origin = destination) deposits in place and has no return trip. */
type FinishTroopCollectMovementResult =
  | { base_movement: MovementEntity; base_arrive_at: number }
  | { base_movement: null; base_arrive_at: null }

const asResource = (wreckage: Wreckage): Resource => ({
  ...wreckage,
  water: 0,
})

/**
 * « Récupérer » arrival (slice 048): the cell's row lock serialises collectors, each takes what is left up to its
 * capacity (plasma → plastic → mushroom), sees the remainder, and gets a `collect` report. Nobody else is notified.
 */
export async function finishTroopCollectMovement({
  player_id,
  movement_id,
  arrived_at,
}: FinishTroopCollectMovementParams): Promise<FinishTroopCollectMovementResult> {
  return runCommand('troop:finish:collect', async () => {
    const repository = Factory.getRepository()

    const movement = await repository.movement.getById(movement_id)
    assert.strictEqual(movement.action, MovementAction.COLLECT)
    if (!movement.isOwnedBy(player_id)) {
      throw new Error(TroopError.MOVEMENT_NOT_OWNER)
    }

    const [
      troops,
      destination_cell,
      logistics,
    ] = await Promise.all([
      repository.troop.listByMovement({ movement_id }),
      repository.cell.getCell({ coordinates: movement.destination }),
      AppService.getLogisticsModifier({ player_id }),
    ])

    // Slice 056: the « Charognard » hauls twice its capacity on a pickup, the Ombres boost multiplies salvage hauling.
    const guild = Factory.getGuildPort()
    const { salvage_capacity } = await guild.bonuses({ player_id })
    const capacity = Math.floor(TroopService.getTotalTransportCapacity({
      troops: troops.map(troop => troop.code === TroopCode.SHADOWS_SCAVENGER
        ? {
          code: troop.code,
          count: troop.count * SCAVENGER_COLLECT_CAPACITY,
        }
        : troop),
      carrier_capacity_multiplier: logistics.transport_capacity,
    }) * salvage_capacity)

    const previous = await repository.cell_wreckage.getForUpdate({ cell_id: destination_cell.id })
    const picked = WreckageService.haul({
      storage: previous ?? NO_WRECKAGE,
      capacity,
    })
    let collected = picked.hauled
    let left = picked.storage

    const is_local = movement.origin.x === movement.destination.x && movement.origin.y === movement.destination.y
    if (is_local && !WreckageService.isEmpty(collected)) {
      // Local pickup: straight into the origin's stock; what does not fit goes back to the cell.
      const overflow = await depositInPlace({
        player_id,
        destination_cell,
        collected,
      })
      collected = {
        plastic: collected.plastic - overflow.plastic,
        mushroom: collected.mushroom - overflow.mushroom,
        plasma: collected.plasma - overflow.plasma,
      }
      left = WreckageService.add(left, overflow)
    }

    await writeWreckageStorage({
      cell_id: destination_cell.id,
      previous,
      amounts: left,
      at: arrived_at,
    })

    await revealWreckage({
      player_ids: [ player_id ],
      cell_ids: [ destination_cell.id ],
      seen_at: arrived_at,
      source: WreckageSource.COLLECT,
    })
    // « Charognard » (slice 056): the wreckage of every crossed cell the owner knows is seen too (slice 064: it maps
    // nothing itself).
    if (troops.some(troop => troop.code === TroopCode.SHADOWS_SCAVENGER && troop.count > 0) && movement.path) {
      const viewer = await Factory.getFogPort().viewer(player_id)
      const crossed = await Promise.all(decodePath(movement.path)
        .filter(coordinates => isKnownTo(viewer, coordinates))
        .map(coordinates => repository.cell.getCell({ coordinates }).catch(() => null)))
      const crossed_ids = crossed.flatMap(cell => cell && cell.id !== destination_cell.id ? [ cell.id ] : [])
      if (crossed_ids.length > 0) {
        await revealWreckage({
          player_ids: [ player_id ],
          cell_ids: crossed_ids,
          seen_at: arrived_at,
          source: WreckageSource.COLLECT,
        })
      }
    }

    // Slice 052: what the collectors actually took (a local pickup minus what went back to the cell).
    await Factory.getObjectiveRecorder().count({
      player_id,
      counter: 'wreckage_collected',
      delta: collected.plastic + collected.mushroom + collected.plasma,
    })

    await repository.report.create(ReportFactory.generateUnread({
      type: ReportType.COLLECT,
      movement,
      troops,
      recorded_at: arrived_at,
      resources: asResource(collected),
      remaining_resources: asResource(left),
    }))

    // « Récupération » and wreckage « Rapatriement » (slice 056): the load leaves for the requester's city.
    if (!is_local && await guild.onCollected({
      player_id,
      movement,
      troops,
      collected: asResource(collected),
      arrived_at,
    })) {
      return {
        base_movement: null,
        base_arrive_at: null,
      }
    }

    if (!is_local) {
      return createReturnBaseTrip({
        inbound_movement: movement,
        troops,
        arrived_at,
        resources: asResource(collected),
        schedule: 'if_future',
      })
    }

    // The collectors are stationed back on their cell.
    const cell_troops = await repository.troop.listInCell({
      cell_id: destination_cell.id,
      player_id,
    })
    const merged = TroopService.mergeTroopsInCell({
      movement_troops: troops,
      destination_troops: cell_troops,
      cell_id: destination_cell.id,
    })
    const merged_ids = new Set(merged.map(troop => troop.id))
    await Promise.all([
      ...merged.map(troop => repository.troop.updateOne(troop, { upsert: true })),
      ...troops.filter(troop => !merged_ids.has(troop.id)).map(troop => repository.troop.delete(troop.id)),
    ])
    await repository.movement.delete(movement.id)

    return {
      base_movement: null,
      base_arrive_at: null,
    }
  })
}

async function depositInPlace({
  player_id,
  destination_cell,
  collected,
}: {
  player_id: string
  destination_cell: CellEntity
  collected: Wreckage
}): Promise<Wreckage> {
  const repository = Factory.getRepository()
  const target = await resolveOwnedDepositTarget({
    destination_cell,
    player_id,
  })
  if (!target) {
    return collected
  }
  const stock = await repository.resource_stock.getByCellId({ cell_id: target.cell_id })
  const {
    stock: updated,
    remaining,
  } = stock.depositUpToCapacity({
    resource: asResource(collected),
    warehouses_capacity: target.warehouses_capacity,
  })
  await repository.resource_stock.updateOne(updated)
  return {
    plastic: remaining.plastic,
    mushroom: remaining.mushroom,
    plasma: remaining.plasma,
  }
}
