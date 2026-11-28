import type {
  PlannedRoute,
  RoutePort,
} from '#app/port/route'
import { WorldService } from '#core/world/service'
import type { Coordinates } from '#core/world/value/coordinates'

/**
 * Open plain everywhere: diagonal steps first, then straight ones, at the straight-line cost. Bound by the test setup
 * so specs that do not test terrain keep simple distances (slice 055).
 */
export class OpenGroundRoutePort implements RoutePort {
  async plan({
    origin,
    destination,
  }: {
    origin: Coordinates
    destination: Coordinates
  }): Promise<PlannedRoute> {
    const cells: Coordinates[] = [ origin ]
    let {
      x,
      y,
    } = origin
    while (x !== destination.x || y !== destination.y) {
      x += Math.sign(destination.x - x)
      y += Math.sign(destination.y - y)
      cells.push({
        x,
        y,
      })
    }
    return {
      distance: WorldService.getDistance({
        origin,
        destination,
      }),
      cells,
      road_steps: 0,
    }
  }

  async isPassable(): Promise<boolean> {
    return true
  }
}
