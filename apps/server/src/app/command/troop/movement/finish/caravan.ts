import { Factory } from '#adapter/factory'
import { createReturnBaseTrip } from '#app/command/troop/movement/shared'
import { caravanPrice } from '#app/command/world-event/opportunity'
import { runCommand } from '#command/run'
import { ReportEntity } from '#core/communication/report/entity'
import { ReportType } from '#core/communication/value/report-type'
import { exchange_lot_size } from '#core/exchange/constant/lot'
import type { ExchangeResource } from '#core/exchange/value/resource'
import { MovementAction } from '#core/troop/constant/movement-action'
import { TroopError } from '#core/troop/error'
import { MovementEntity } from '#core/troop/movement/entity'
import type { WorldEventRecord } from '#core/world-event/type'
import { id } from '#shared/identification'
import { Resource } from '#shared/resource'
import assert from 'assert'

interface FinishTroopCaravanMovementResult {
  base_movement: MovementEntity
  base_arrive_at: number
}

/**
 * Arrival of a `caravan` movement (slice 053 « Caravane marchande »): one transaction locking the caravan row sells
 * `min(carried lots, remaining lots, player cap left)` at the seller's faction price; the water and the unsold goods ride
 * home on the return trip (counted, never checked). After the caravan left or sold out, nothing is sold. A `caravan`
 * report goes to the seller; `caravan_sales`, `water_earned` and, on a first sale, `world_events_participated` count.
 */
export async function finishTroopCaravanMovement({
  player_id,
  movement_id,
  arrived_at,
}: {
  player_id: string
  movement_id: string
  arrived_at: number
}): Promise<FinishTroopCaravanMovementResult> {
  return runCommand('troop:finish:caravan', async () => {
    const repository = Factory.getRepository()
    const movement = await repository.movement.getById(movement_id)
    assert.strictEqual(movement.action, MovementAction.CARAVAN)
    if (!movement.isOwnedBy(player_id)) {
      throw new Error(TroopError.MOVEMENT_NOT_OWNER)
    }
    const troops = await repository.troop.listByMovement({ movement_id })
    const seller = await repository.player.get(player_id)

    const candidates = (await repository.world_event.listByStatuses([ 'active' ])).filter(event => event.code === 'merchant_caravan'
      && event.point?.x === movement.destination.x
      && event.point?.y === movement.destination.y)
    const caravan: WorldEventRecord | null = candidates.length > 0
      ? await repository.world_event.getForUpdate(candidates[0].id)
      : null
    const open = caravan && caravan.status === 'active' && arrived_at < caravan.ends_at && caravan.params.resource ? caravan : null
    const resource = open?.params.resource ?? null

    let sold = 0
    let price = 0
    let carried_lots: number
    if (open && resource) {
      const lot = exchange_lot_size[resource]
      carried_lots = Math.floor(movement.resources[resource] / lot)
      const participant = await repository.world_event.getParticipant({
        world_event_id: open.id,
        player_id,
      })
      const remaining = Math.max(0, (open.params.total_lots ?? 0) - (open.state.sold_lots ?? 0))
      const cap_left = Math.max(0, (open.params.player_cap ?? 0) - (participant?.lots_sold ?? 0))
      sold = Math.min(carried_lots, remaining, cap_left)
      price = open.params.prices?.[seller.faction_code] ?? await caravanPrice({
        faction_code: seller.faction_code,
        resource,
        at: arrived_at,
      })
    }
    const water = sold * price
    const cargo: Resource = { ...movement.resources }
    if (resource && sold > 0) {
      cargo[resource] -= sold * exchange_lot_size[resource]
      cargo.water += water
    }

    if (open && sold > 0) {
      await repository.world_event.update({
        ...open,
        state: {
          ...open.state,
          sold_lots: (open.state.sold_lots ?? 0) + sold,
        },
      })
      const { created } = await repository.world_event.addToParticipant({
        world_event_id: open.id,
        player_id,
        delta: { lots_sold: sold },
      })
      const recorder = Factory.getObjectiveRecorder()
      await recorder.count({
        player_id,
        counter: 'caravan_sales',
      })
      await recorder.count({
        player_id,
        counter: 'water_earned',
        delta: water,
      })
      if (created) {
        await recorder.count({
          player_id,
          counter: 'world_events_participated',
        })
      }
    }

    const {
      base_movement, base_arrive_at 
    } = await createReturnBaseTrip({
      inbound_movement: movement,
      troops,
      arrived_at,
      resources: cargo,
      schedule: 'if_future',
    })

    const sale_resource = resource ?? (([
      'plastic',
      'mushroom',
      'plasma',
    ] as const).find(key => movement.resources[key] > 0) ?? 'plastic')
    await repository.report.createCaravanReport({
      report: ReportEntity.create({
        id: id(),
        type: ReportType.CARAVAN,
        was_read: false,
        player_id,
        troops: troops.map(troop => ({
          code: troop.code,
          count: troop.count,
        })),
        recorded_at: arrived_at,
        origin: movement.origin,
        destination: movement.destination,
        resources: {
          plastic: 0,
          mushroom: 0,
          plasma: 0,
          water,
        },
        remaining_resources: cargo,
      }),
      metadata: {
        world_event_id: open?.id ?? null,
        resource: sale_resource as ExchangeResource,
        lots_sold: sold,
        price,
        water,
        unsold_lots: Math.max(0, Math.floor(cargo[sale_resource] / exchange_lot_size[sale_resource])),
      },
    })

    return {
      base_movement,
      base_arrive_at,
    }
  })
}
