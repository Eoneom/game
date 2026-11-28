import { Factory } from '#adapter/factory'
import { TroopError } from '#core/troop/error'
import { encodePath } from '#core/world/path/encoding'
import type { Coordinates } from '#core/world/value/coordinates'

interface MovementRoute {
  /** Path cost: the movement distance (slice 055 §4). */
  distance: number
  /** Compressed cells, stored on the movement. */
  path: string
  /** Cells crossed after the origin. */
  steps: number
  /** Of which on a road. */
  road_steps: number
}

/**
 * The fastest route between two cells (slice 055 §4), for every travelling thing: attacks, reinforcements and
 * returns, explores and expeditions, base and settle movements, pickups, exchange convoys, caravans and hordes.
 * Throws `movement:unreachable` when there is none.
 */
export async function planMovementRoute({
  origin,
  destination,
}: {
  origin: Coordinates
  destination: Coordinates
}): Promise<MovementRoute> {
  const route = await Factory.getRoutePort().plan({
    origin,
    destination,
  })
  if (!route) {
    throw new Error(TroopError.MOVEMENT_UNREACHABLE)
  }
  return {
    distance: route.distance,
    path: encodePath(route.cells),
    steps: route.cells.length - 1,
    road_steps: route.road_steps,
  }
}
