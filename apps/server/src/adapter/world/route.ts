import { Factory } from '#adapter/factory'
import type {
  PlannedRoute,
  RoutePort,
} from '#app/port/route'
import { WorldCellCache } from '#app/query/world/world-cells'
import type { Coordinates } from '#core/world/value/coordinates'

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

  async isPassable(coordinates: Coordinates): Promise<boolean> {
    const { path_finder } = await WorldCellCache.get(Factory.getRepository())
    return path_finder.isPassable(coordinates)
  }
}
