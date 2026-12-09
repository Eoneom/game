import { Factory } from '#app/factory'
import { AppService } from '#app/service'
import { runCommand } from '#command/run'
import { planMovementRoute } from '#app/command/troop/movement/route'
import { AppEvent } from '#core/events'
import { OutpostError } from '#core/outpost/error'
import { OutpostType } from '#core/outpost/constant/type'
import { ResourceStockEntity } from '#core/resources/resource-stock/entity'
import { MovementAction } from '#core/troop/constant/movement-action'
import { TroopService } from '#core/troop/service'
import { WorldService } from '#core/world/service'
import type { Coordinates } from '#core/world/value/coordinates'
import { now } from '#shared/time'

interface AbandonOutpostParams {
  player_id: string
  outpost_id: string
}

interface AbandonOutpostResult {
  outpost_id: string
  /** The troops' way home, `null` when the outpost was empty or the player has no city to go to. */
  movement_id: string | null
  destination: Coordinates | null
}

/**
 * `POST /outpost/:id/abandon` (slice 058): the troops on the outpost start home to the nearest own city, the stock
 * is lost, the outpost is deleted and the cell is free. Refused (`outpost:abandon-blocked`) while a battle is running
 * on it, own troops are travelling to it or an improvement (060) is under way there.
 */
export async function abandonOutpost({
  player_id,
  outpost_id,
}: AbandonOutpostParams): Promise<AbandonOutpostResult> {
  const result = await runCommand('outpost:abandon', async () => {
    const repository = Factory.getRepository()
    const job_queue = Factory.getJobQueue()
    const at = now()

    const outpost = await repository.outpost.getById(outpost_id)
    if (!outpost.isOwnedBy(player_id)) {
      throw new Error(OutpostError.NOT_OWNER)
    }
    const cell = await repository.cell.getById(outpost.cell_id)

    const [
      battles,
      movements,
      work,
    ] = await Promise.all([
      repository.battle.countInProgressByTarget({ target_id: outpost.id }),
      repository.movement.list({ player_id }),
      repository.terraform.findWorkByOutpost(outpost.id),
    ])
    const travelling = movements.some(movement => movement.destination.x === cell.coordinates.x && movement.destination.y === cell.coordinates.y)
    if (battles > 0 || travelling || work) {
      throw new Error(OutpostError.ABANDON_BLOCKED)
    }

    const troops = (await repository.troop.listInCell({
      cell_id: cell.id,
      player_id,
    })).filter(troop => troop.movement_id === null)
    const present = troops.filter(troop => troop.count > 0)

    // Nearest own city by straight line, then its path (055 §4).
    const cities = await repository.city.list({ player_id })
    const city_cells = await Promise.all(cities.map(city => repository.cell.getById(city.cell_id)))
    const home = [ ...city_cells ].sort((left, right) => WorldService.getDistance({
      origin: cell.coordinates,
      destination: left.coordinates,
    }) - WorldService.getDistance({
      origin: cell.coordinates,
      destination: right.coordinates,
    }))[0] ?? null

    let movement_id: string | null = null
    let arrive_at = 0
    if (present.length > 0 && home) {
      const route = await planMovementRoute({
        origin: cell.coordinates,
        destination: home.coordinates,
        player_id,
      })
      const [
        propulsion_level,
        logistics,
      ] = await Promise.all([
        AppService.getTacticalPropulsionLevel({ player_id }),
        AppService.getLogisticsModifier({ player_id }),
      ])
      const created = TroopService.createMovement({
        troops: present.map(troop => ({
          code: troop.code,
          count: troop.count,
        })),
        start_at: at,
        distance: route.distance,
        path: route.path,
        origin: cell.coordinates,
        destination: home.coordinates,
        player_id,
        action: MovementAction.BASE,
        propulsion_level,
        non_combat_speed_multiplier: logistics.non_combat_speed,
        duration_multiplier: Factory.getWorldEventService().getMovementDurationMultiplier(cell.coordinates, home.coordinates, at),
        // Listed under « Retours » (slice 045).
        is_return: true,
      })
      await repository.movement.create(created.movement)
      await Promise.all(TroopService.assignToMovement({
        troops: present,
        movement_id: created.movement.id,
      }).map(troop => repository.troop.updateOne(troop)))
      movement_id = created.movement.id
      arrive_at = created.arrive_at
    }

    // Empty stacks stay behind on the cell; every stationary row of the player there goes with the outpost.
    await Promise.all(troops
      .filter(troop => movement_id === null || troop.count === 0)
      .map(troop => repository.troop.delete(troop.id)))

    // The stock is lost: the cell's stock starts again from zero.
    const stock = await repository.resource_stock.getByCellId({ cell_id: cell.id })
    await repository.resource_stock.updateOne(ResourceStockEntity.create({
      ...stock,
      plastic: 0,
      mushroom: 0,
      plasma: 0,
      water: 0,
      last_plastic_gather: at,
      last_mushroom_gather: at,
      last_plasma_gather: at,
      last_water_gather: at,
    }))

    // Its resource routes end like those of a lost outpost (061).
    await Factory.getResourceRoutePort().onSettlementBattle({
      cell_id: cell.id,
      defender_player_id: player_id,
      lost: {
        kind: 'outpost',
        id: outpost.id,
      },
      at,
    })
    await repository.outpost.delete(outpost.id)
    // A permanent outpost's cells go to the next settlement covering them, or become free (slice 065).
    if (outpost.type === OutpostType.PERMANENT) {
      await Factory.getTerritoryPort().onSettlementChanged({
        cell: { coordinates: cell.coordinates },
        kind: 'outpost',
        at,
      })
    }
    // What the outpost showed stays as sightings; watchers see the cell empty (slice 064).
    await Factory.getFogPort().onSettlementChanged({
      coordinates: cell.coordinates,
      at,
      lost: {
        player_id,
        kind: 'outpost',
      },
    })

    if (movement_id) {
      await job_queue.scheduleTroopMovementFinish({
        player_id,
        movement_id,
        execute_at: arrive_at,
      })
    }

    return {
      outpost_id: outpost.id,
      movement_id,
      destination: movement_id && home ? home.coordinates : null,
    }
  })

  Factory.getEventBus().emit(AppEvent.OutpostDeleted, {
    player_id,
    outpost_id,
  })
  return result
}
