import {
  BASE_STEP,
  DIAGONAL_FACTOR,
} from '#core/world/constant/terrain'
import { Coordinates } from '#core/world/value/coordinates'
import { normalizeCoordinate } from '#core/world/helper'

export class WorldService {
  static getRandomCoordinates(): Coordinates {
    return {
      x: normalizeCoordinate(Math.random()),
      y: normalizeCoordinate(Math.random())
    }
  }

  /**
   * Straight-line estimate on open plain (slice 055): octile distance × `BASE_STEP` (2 500 per orthogonal step,
   * × 1.414 per diagonal one). Movements use the real path cost (`RoutePort`); this one only ranks destinations.
   */
  static getDistance({
    origin,
    destination
  }: {
    origin: Coordinates
    destination: Coordinates
  }): number {
    const dx = Math.abs(origin.x - destination.x)
    const dy = Math.abs(origin.y - destination.y)
    return Math.round((Math.max(dx, dy) + (DIAGONAL_FACTOR - 1) * Math.min(dx, dy)) * BASE_STEP)
  }
}
