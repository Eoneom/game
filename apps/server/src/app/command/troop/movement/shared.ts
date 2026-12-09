import { Factory } from '#app/factory'
import { AppService } from '#app/service'
import { ProductionService } from '#app/service/production'
import { MovementAction } from '#core/troop/constant/movement-action'
import { TroopEntity } from '#core/troop/entity'
import { MovementEntity } from '#core/troop/movement/entity'
import { TroopService } from '#core/troop/service'
import { CellEntity } from '#core/world/cell/entity'
import { Coordinates } from '#core/world/value/coordinates'
import { planMovementRoute } from '#app/command/troop/movement/route'
import { destinationProblem } from '#app/command/route/shared'
import type { RouteTripOutcome } from '#core/route/type'
import { Resource, WarehouseCapacity } from '#shared/resource'
import { now } from '#shared/time'

export async function createReturnBaseTrip({
  inbound_movement,
  troops,
  arrived_at,
  resources,
  schedule,
  home,
}: {
  inbound_movement: MovementEntity
  troops: TroopEntity[]
  arrived_at: number
  resources?: Resource
  schedule: 'if_future' | 'always'
  /** Where the troops go back to; defaults to the inbound origin (a redirected exchange convoy goes to its order city). */
  home?: Coordinates
}): Promise<{ base_movement: MovementEntity; base_arrive_at: number }> {
  const repository = Factory.getRepository()

  const {
    movement: base_movement,
    arrive_at: base_arrive_at,
  } = await createTripHome({
    player_id: inbound_movement.player_id,
    from: inbound_movement.destination,
    home: home ?? inbound_movement.origin,
    troops,
    start_at: arrived_at,
    resources,
    schedule,
    // The carriers' return trip of an exchange convoy stays out of the movement cap (slice 035).
    exchange_trade_id: inbound_movement.exchange_trade_id,
    // The carriers of a resource route trip come home as part of the route (slice 061).
    route_id: inbound_movement.route_id,
  })

  await repository.movement.delete(inbound_movement.id)

  return { base_movement, base_arrive_at }
}

/**
 * A return trip (`is_return`, listed under « Retours ») of troops standing on or arriving at `from`: the movement is
 * created, the troops attached to it and its finish scheduled. Field posts (slice 064) send their troops home with it.
 */
export async function createTripHome({
  player_id,
  from,
  home,
  troops,
  start_at,
  resources,
  schedule,
  exchange_trade_id = null,
  route_id = null,
}: {
  player_id: string
  from: Coordinates
  home: Coordinates
  troops: TroopEntity[]
  start_at: number
  resources?: Resource
  schedule: 'if_future' | 'always'
  exchange_trade_id?: string | null
  route_id?: string | null
}): Promise<{ movement: MovementEntity; arrive_at: number }> {
  const repository = Factory.getRepository()
  const job_queue = Factory.getJobQueue()

  // The way home follows its own fastest path (slice 055 §4).
  const route = await planMovementRoute({
    origin: from,
    destination: home,
    player_id,
  })
  const distance = route.distance

  const [
    propulsion_level,
    logistics,
    relic_speed_multiplier,
    guild_speed_multiplier
  ] = await Promise.all([
    AppService.getTacticalPropulsionLevel({ player_id }),
    // Returns without combat units get the faction logistics speed bonus (slice 039).
    AppService.getLogisticsModifier({ player_id }),
    // Relic `player`-scope speed effects (slice 050); a return never leaves the holding city.
    AppService.getRelicSpeedMultiplier({
      player_id,
      origin: from,
      troop_codes: troops.map(troop => troop.code),
    }),
    // Returning carriers of a Convoyeur, Relais routier at home (slice 056).
    AppService.getGuildSpeedMultiplier({
      player_id,
      origin: from,
      destination: home,
      troop_codes: troops.map(troop => troop.code),
      is_return: true,
    }),
  ])

  const {
    movement,
    arrive_at,
  } = TroopService.createMovement({
    troops,
    start_at,
    distance,
    origin: from,
    destination: home,
    player_id,
    action: MovementAction.BASE,
    resources,
    propulsion_level,
    non_combat_speed_multiplier: logistics.non_combat_speed,
    relic_speed_multiplier: relic_speed_multiplier * guild_speed_multiplier,
    // A return leaving or entering a storm or mist region is slowed too (slice 053).
    duration_multiplier: Factory.getWorldEventService().getMovementDurationMultiplier(from, home, start_at),
    exchange_trade_id,
    // Listed under « Retours » (or « Convois » for exchange carriers) on the movements page (slice 045).
    is_return: true,
    path: route.path,
    route_id,
  })

  const movement_troops = TroopService.assignToMovement({
    troops,
    movement_id: movement.id,
  })

  await repository.movement.create(movement)
  await Promise.all(movement_troops.map(troop => repository.troop.updateOne(troop)))

  const should_schedule = schedule === 'always' || arrive_at > now()
  if (should_schedule) {
    await job_queue.scheduleTroopMovementFinish({
      player_id,
      movement_id: movement.id,
      execute_at: arrive_at,
    })
  }
  // Slice 068: return trips cross ambushes too.
  await Factory.getFieldPort().onMovementPlanned({
    movement,
    at: start_at,
  })

  return {
    movement,
    arrive_at,
  }
}

export async function resolveOwnedDepositTarget({
  destination_cell,
  player_id,
}: {
  destination_cell: CellEntity
  player_id: string
}): Promise<{ cell_id: string; warehouses_capacity: WarehouseCapacity } | null> {
  const repository = Factory.getRepository()

  const city = await repository.city.searchByCell({ cell_id: destination_cell.id })
  const outpost = await repository.outpost.searchByCell({ cell_id: destination_cell.id })

  const owned_city = city?.isOwnedBy(player_id) ? city : null
  const owned_outpost = outpost?.isOwnedBy(player_id) ? outpost : null

  if (!owned_city && !owned_outpost) {
    return null
  }

  const warehouses_capacity = owned_city
    ? await ProductionService.getCityWarehousesCapacity({ city_id: owned_city.id })
    : await ProductionService.getOutpostWarehousesCapacity({ player_id })

  return {
    cell_id: destination_cell.id,
    warehouses_capacity,
  }
}

/**
 * Slice 061: where a resource route trip unloads when the destination is not the owner's own city or outpost: the city
 * of a current ally who does not refuse the sender. Otherwise why it cannot (the cargo rides home).
 */
export async function resolveRouteDepositTarget({
  movement,
  destination_cell,
}: {
  movement: MovementEntity
  destination_cell: CellEntity
}): Promise<
  | { kind: 'ally', cell_id: string, warehouses_capacity: WarehouseCapacity, owner_player_id: string }
  | { kind: Exclude<RouteTripOutcome, 'delivered'> }
> {
  const city = await Factory.getRepository().city.searchByCell({ cell_id: destination_cell.id })
  const problem = await destinationProblem({
    player_id: movement.player_id,
    destination: city
      ? {
        endpoint: {
          kind: 'city',
          id: city.id,
        },
        owner_player_id: city.player_id,
        cell_id: destination_cell.id,
        coordinates: destination_cell.coordinates,
        label: city.name,
        permanent: true,
      }
      : null,
  })
  if (problem || !city) {
    return { kind: problem ?? 'destination_lost' }
  }
  return {
    kind: 'ally',
    cell_id: destination_cell.id,
    warehouses_capacity: await ProductionService.getCityWarehousesCapacity({ city_id: city.id }),
    owner_player_id: city.player_id,
  }
}
