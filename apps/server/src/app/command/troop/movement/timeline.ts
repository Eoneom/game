import { Factory } from '#adapter/factory'
import type { MovementEntity } from '#core/troop/movement/entity'
import { MovementTimeline } from '#core/troop/movement/timeline'
import { decodePath } from '#core/world/path/encoding'
import type { Coordinates } from '#core/world/value/coordinates'

/** The cells of the movement's current leg: its stored path, else a straight hop origin → destination. */
export const legCells = (movement: Pick<MovementEntity, 'path' | 'origin' | 'destination'>): Coordinates[] => {
  const path = decodePath(movement.path)
  return path.length >= 2 ? path : [
    movement.origin,
    movement.destination,
  ]
}

/** Slice 068 §2: the movement's timeline from its stored path, its step costs and its leg anchor. */
export async function loadMovementTimeline(movement: Pick<MovementEntity, 'path' | 'origin' | 'destination' | 'started_at' | 'arrive_at' | 'leg_started_at' | 'leg_start_cost'>): Promise<MovementTimeline> {
  const cells = legCells(movement)
  const cumulative = await Factory.getRoutePort().cumulativeCosts(cells)
  return MovementTimeline.of({
    cells,
    cumulative,
    movement,
  })
}
