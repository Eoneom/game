import type { Coordinates, MovementControls, Resource } from '@eoneom/api-client'

import { formatCoordinates } from '#helpers/coordinates'
import { MovementControlReasonLabels } from '#helpers/error-translations'
import type { LocationDirectory } from '#movement/location-label'

export interface ControlledMovement {
  id: string
  controls: MovementControls
  route_id: string | null
  resources: Resource
  /** The last cell entered (the detail only). */
  current?: { coordinates: Coordinates } | null
}

const sameCell = (left: Coordinates, right: Coordinates): boolean => left.x === right.x && left.y === right.y

/**
 * The consequence lines of « Halte » (slice 068 §15): where the troops stop and for how long, the paused route, the
 * water lost on an outpost.
 */
export const haltConsequences = (movement: ControlledMovement, directory?: LocationDirectory): string[] => {
  const cell = movement.current?.coordinates ?? null
  const lines = [
    cell
      ? `Les troupes s'arrêtent en ${formatCoordinates(cell)} et y restent 24 h au plus.`
      : 'Les troupes s\'arrêtent sur la dernière case atteinte et y restent 24 h au plus.',
  ]
  if (movement.route_id) lines.push('La route sera mise en pause.')
  if (cell && movement.resources.water > 0 && directory?.outposts.some(outpost => sameCell(outpost.coordinates, cell))) {
    lines.push('L\'eau transportée sera perdue.')
  }
  return lines
}

/** Why the movement cannot be halted nor redirected, in words. */
export const controlReasonLabel = (controls: MovementControls): string | null =>
  controls.reason ? MovementControlReasonLabels[controls.reason] : null
