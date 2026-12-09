import { Factory } from '#app/factory'
import { TroopError } from '#core/troop/error'
import type { MapKnowledge } from '#core/world/fog/knowledge'
import { encodePath } from '#core/world/path/encoding'
import type { Coordinates } from '#core/world/value/coordinates'

/** What a player knows of the map to plan a path (slice 064): `null` = everything (system players, no player). */
export const loadPathKnowledge = (player_id: string | null): Promise<MapKnowledge | null> =>
  player_id === null ? Promise.resolve(null) : Factory.getFogPort().knownCells(player_id)

interface MovementRoute {
  /** Path cost: the movement distance (slice 055 §4). */
  distance: number
  /** Compressed cells, stored on the movement. */
  path: string
  /** Cells crossed after the origin. */
  steps: number
  /** Of which on a road the player knows. */
  road_steps: number
}

/**
 * The fastest route between two cells (slice 055 §4), for every travelling thing: attacks, reinforcements and
 * returns, explores and expeditions, base and settle movements, pickups, exchange convoys and caravans. Throws
 * `movement:unreachable` when there is none.
 *
 * Slice 064 « Paths under the fog »: the path, and so its distance and duration, use what `player_id` knows (own ∪
 * alliance map, one read): a cell they have not mapped costs its ground only, so a road under the fog neither attracts
 * the path nor speeds the troops. System players and `player_id: null` plan with the whole map. A caller that plans
 * several routes for one player reads `loadPathKnowledge` once and passes it as `known`.
 */
export async function planMovementRoute({
  origin,
  destination,
  player_id,
  known,
}: {
  origin: Coordinates
  destination: Coordinates
  /** The player whose troops (or goods) travel. */
  player_id: string | null
  /** Their known cells, when the caller has already read them. */
  known?: MapKnowledge | null
}): Promise<MovementRoute> {
  const route = await Factory.getRoutePort().plan({
    origin,
    destination,
    known: known !== undefined ? known : await loadPathKnowledge(player_id),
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
