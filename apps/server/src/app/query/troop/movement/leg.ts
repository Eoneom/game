import {
  type MovementControls,
  movementControls,
} from '#app/command/troop/movement/control'
import {
  legCells,
  loadMovementTimeline,
} from '#app/command/troop/movement/timeline'
import type { MovementEntity } from '#core/troop/movement/entity'
import { pathWaypoints } from '#core/world/path/encoding'
import type { Coordinates } from '#core/world/value/coordinates'

/** Slice 068 §2.3: the current leg of a movement as the movements page and the map show it. */
export interface MovementLegInfo {
  /** When the current leg sets off (departure, end of a regrouping or of a battle delay). */
  leg_departure_at: number
  /** Index of the anchor cell in the stored path (0 for a new path). */
  leg_start_index: number
  /** `leg_departure_at` while the troops still wait on their anchor cell (regrouping, battle delay). */
  paused_until: number | null
  /** Turn points of the current leg, from its anchor cell to the destination. */
  path: [number, number][]
  target_movement_id: string | null
  controls: MovementControls
  /** The last cell entered, on the detail only. */
  current: { coordinates: Coordinates, index: number } | null
}

const polyline = (cells: Coordinates[]): [number, number][] => pathWaypoints(cells).map(cell => [
  cell.x,
  cell.y,
])

/**
 * The leg fields of a movement (§2.3). The step costs are read only when needed: a delayed movement (anchor past
 * the first cell) or the detail's `current`.
 */
export async function describeMovementLeg({
  movement,
  player_id,
  at,
  with_current = false,
}: {
  movement: MovementEntity
  player_id: string
  at: number
  with_current?: boolean
}): Promise<MovementLegInfo> {
  const leg_departure_at = movement.legStartedAt()
  const cells = legCells(movement)
  let leg_start_index = 0
  let current: MovementLegInfo['current'] = null
  if (movement.leg_start_cost > 0 || (with_current && movement.arrive_at !== null)) {
    const timeline = await loadMovementTimeline(movement)
    leg_start_index = timeline.anchor_index
    if (with_current) {
      const position = timeline.positionAt(at)
      current = {
        coordinates: position.cell,
        index: position.index,
      }
    }
  }
  return {
    leg_departure_at,
    leg_start_index,
    paused_until: leg_departure_at > at ? leg_departure_at : null,
    path: polyline(cells.slice(leg_start_index)),
    target_movement_id: movement.target_movement_id,
    controls: await movementControls(movement, player_id),
    current,
  }
}
