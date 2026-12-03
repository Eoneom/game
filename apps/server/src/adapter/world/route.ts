import { Factory } from '#adapter/factory'
import type {
  PlannedRoute,
  RoutePort,
} from '#app/port/route'
import { WorldCellCache } from '#app/query/world/world-cells'
import type { PathFinder } from '#core/world/path/finder'
import {
  MEETING_REACH_CACHE_SIZE,
  MEETING_REACH_CACHE_TTL_MS,
} from '#core/troop/interception/constant'
import { BASE_STEP } from '#core/world/constant/terrain'
import type { Coordinates } from '#core/world/value/coordinates'

type ReachEntry = { at: number, distances: Map<string, number> }

/**
 * Slice 068 §6.2: the bounded Dijkstra of an origin depends on the origin and the bound only, so it is kept per path
 * finder (a road rebuild makes a new one), LRU, for a short time: the estimate runs again on each troop change.
 */
const reach_caches = new WeakMap<PathFinder, Map<string, ReachEntry>>()

function cachedReach(path_finder: PathFinder, origin: Coordinates, max_distance: number): Map<string, number> {
  let cache = reach_caches.get(path_finder)
  if (!cache) {
    cache = new Map()
    reach_caches.set(path_finder, cache)
  }
  // Bound bucket: rounded up to 5 plain steps, so close bounds share an entry.
  const bucket = Math.ceil(max_distance / (5 * BASE_STEP)) * 5 * BASE_STEP
  const key = `${origin.x},${origin.y}:${bucket}`
  const at = Date.now()
  const hit = cache.get(key)
  if (hit && at - hit.at <= MEETING_REACH_CACHE_TTL_MS) {
    cache.delete(key)
    cache.set(key, hit)
    return hit.distances
  }
  const distances = path_finder.reach({
    origin,
    max_distance: bucket,
  })
  cache.set(key, {
    at,
    distances,
  })
  while (cache.size > MEETING_REACH_CACHE_SIZE) {
    const oldest = cache.keys().next().value
    if (oldest === undefined) {
      break
    }
    cache.delete(oldest)
  }
  return distances
}

/** A* over the world kept in memory (slice 055 §4): no database read per route. */
export class TerrainRoutePort implements RoutePort {
  async plan({
    origin,
    destination,
  }: {
    origin: Coordinates
    destination: Coordinates
  }): Promise<PlannedRoute | null> {
    const { path_finder } = await WorldCellCache.get(Factory.getRepository())
    return path_finder.find({
      origin,
      destination,
    })
  }

  async cumulativeCosts(cells: Coordinates[]): Promise<number[]> {
    const { path_finder } = await WorldCellCache.get(Factory.getRepository())
    return path_finder.cumulativeCosts(cells)
  }

  async reach({
    origin,
    max_distance,
  }: { origin: Coordinates, max_distance: number }): Promise<Map<string, number>> {
    const { path_finder } = await WorldCellCache.get(Factory.getRepository())
    return cachedReach(path_finder, origin, max_distance)
  }

  async isPassable(coordinates: Coordinates): Promise<boolean> {
    const { path_finder } = await WorldCellCache.get(Factory.getRepository())
    return path_finder.isPassable(coordinates)
  }
}
