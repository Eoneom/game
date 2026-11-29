import { Factory } from '#adapter/factory'
import {
  createReturnBaseTrip,
  resolveOwnedDepositTarget,
  resolveRouteDepositTarget,
} from '#app/command/troop/movement/shared'
import { runCommand } from '#command/run'
import { ReportFactory } from '#core/communication/report/factory'
import { ReportType } from '#core/communication/value/report-type'
import { MovementAction } from '#core/troop/constant/movement-action'
import { TroopError } from '#core/troop/error'
import { MovementEntity } from '#core/troop/movement/entity'
import type { RouteTripOutcome } from '#core/route/type'
import { Resource } from '#shared/resource'
import assert from 'assert'

export interface FinishTroopTransportMovementParams {
  player_id: string
  movement_id: string
  arrived_at: number
}

export type FinishTroopTransportMovementResult = {
  base_movement: MovementEntity
  base_arrive_at: number
} | {
  /** A guild pickup (slice 056): the carriers left again toward the requester; no return trip yet. */
  base_movement: null
  base_arrive_at: null
}

export async function finishTroopTransportMovement({
  player_id,
  movement_id,
  arrived_at,
}: FinishTroopTransportMovementParams): Promise<FinishTroopTransportMovementResult> {
  return runCommand('troop:finish:transport', async () => {
    const repository = Factory.getRepository()

    const movement = await repository.movement.getById(movement_id)

    assert.strictEqual(movement.action, MovementAction.TRANSPORT)

    if (!movement.isOwnedBy(player_id)) {
      throw new Error(TroopError.MOVEMENT_NOT_OWNER)
    }

    const troops = await repository.troop.listByMovement({ movement_id })
    const destination_cell = await repository.cell.getCell({ coordinates: movement.destination })

    let remaining: Resource = { ...movement.resources }
    let deposited: Resource = {
      plastic: 0,
      mushroom: 0,
      plasma: 0,
      water: 0,
    }

    // Guild board deliveries and pickups (slice 056); a resource route trip never serves a guild job (slice 061).
    const guild_outcome = movement.route_id ? null : await Factory.getGuildPort().onTransportArrived({
      player_id,
      movement,
      troops,
      arrived_at,
    })
    if (guild_outcome?.kind === 'picked_up') {
      return {
        base_movement: null,
        base_arrive_at: null,
      }
    }

    const owned_target = guild_outcome ? null : await resolveOwnedDepositTarget({
      destination_cell,
      player_id,
    })
    // Slice 061: a route trip may unload in an ally's city instead (new deposit path).
    const route_target = movement.route_id && !guild_outcome && !owned_target
      ? await resolveRouteDepositTarget({
        movement,
        destination_cell,
      })
      : null
    const deposit_target = owned_target ?? (route_target?.kind === 'ally' ? route_target : null)

    if (guild_outcome) {
      deposited = guild_outcome.deposited
      remaining = guild_outcome.remaining
    } else if (deposit_target) {
      const stock = await repository.resource_stock.getByCellId({ cell_id: deposit_target.cell_id })
      const {
        stock: updated_stock,
        deposited: deposited_cargo,
        remaining: leftover,
      } = stock.depositUpToCapacity({
        resource: movement.resources,
        warehouses_capacity: deposit_target.warehouses_capacity,
      })

      deposited = deposited_cargo
      remaining = leftover
      await repository.resource_stock.updateOne(updated_stock)
    }

    const report = ReportFactory.generateUnread({
      type: ReportType.TRANSPORT,
      movement,
      troops,
      recorded_at: arrived_at,
      resources: deposited,
      remaining_resources: remaining,
    })

    const { base_movement, base_arrive_at } = await createReturnBaseTrip({
      inbound_movement: movement,
      troops,
      arrived_at,
      resources: remaining,
      schedule: 'if_future',
    })

    if (movement.route_id) {
      // No transport report for a route trip: the route history replaces it; an ally gets a delivery report.
      const outcome: RouteTripOutcome = !route_target || route_target.kind === 'ally' ? 'delivered' : route_target.kind
      await Factory.getResourceRoutePort().onTripArrived({
        movement,
        outcome,
        deposited,
        ally_player_id: route_target?.kind === 'ally' ? route_target.owner_player_id : null,
        arrived_at,
      })
    } else {
      await repository.report.create(report)
    }

    // Outbound delivery only (the return trip is a `base` movement): what actually reached the stock.
    const recorder = Factory.getObjectiveRecorder()
    await recorder.count({
      player_id,
      counter: 'transports_delivered',
    })
    await recorder.count({
      player_id,
      counter: 'resources_transported',
      delta: deposited.plastic + deposited.mushroom + deposited.plasma + deposited.water,
    })

    return { base_movement, base_arrive_at }
  })
}
