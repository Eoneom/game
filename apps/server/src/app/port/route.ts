import type { Coordinates } from '#core/world/value/coordinates'

/** The fastest route of a movement over the terrain (slice 055 §4). */
export interface PlannedRoute {
  /** Summed step costs: the movement distance. */
  distance: number
  /** Every cell crossed, origin and destination included. */
  cells: Coordinates[]
  /** Steps onto a road cell. */
  road_steps: number
}

/** Routes of every travelling thing (slice 055 §4). */
export interface RoutePort {
  /** `null` when the destination is impassable or cut off from the origin (`movement:unreachable`). */
  plan(args: { origin: Coordinates, destination: Coordinates }): Promise<PlannedRoute | null>
  /** Whether troops may stand on the cell (passable terrain). */
  isPassable(coordinates: Coordinates): Promise<boolean>
  /**
   * Summed step costs along a stored path (slice 065 §4): `0` at the origin, the movement distance at the last cell.
   * Spreads a movement's duration along its path for passage times.
   */
  cumulativeCosts(cells: Coordinates[]): Promise<number[]>
  /**
   * Path distance of every cell within `max_distance` of `origin`, keyed `x,y` (one bounded Dijkstra, the step rules
   * of `plan`). Slice 068's meeting-cell search; cached per origin and bound.
   */
  reach(args: { origin: Coordinates, max_distance: number }): Promise<Map<string, number>>
}
