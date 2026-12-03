import type { FactionCode } from '@server-core/faction/constant/code'
import type { FieldPostStance } from '@server-core/troop/post/constant'
import { GenericResponse } from '../../response'
import { Coordinates } from '../shared/coordinates'

/** Owner of a foreign stack or movement in view, from the viewer's side. */
export interface WorldSightingOwner {
  player_id: string
  name: string
  faction_code: FactionCode
  alliance_tag: string | null
}

export type WorldSightingRelation = 'ally' | 'faction' | 'enemy' | 'system'

/** Other players' stationary troops on an En vue cell without a settlement. No count, no composition. */
export interface WorldSightingStack {
  coordinates: Coordinates
  owner: WorldSightingOwner
  relation: WorldSightingRelation
  /**
   * Slice 068 §4.2: `hold` or `intercept`; `ambush` only from effective Détection 3, or on the viewer's or an
   * ally's territory (below that an ambush post is not listed at all).
   */
  stance: FieldPostStance
}

/** A run of path cells inside the viewer's vision, with when the movement enters and leaves it. */
export interface WorldSightingStretch {
  points: [number, number][]
  enter_at: number
  exit_at: number
}

/** Another player's movement in flight, known only along its visible stretches. */
export interface WorldSightingMovement {
  /** Usable as `target_movement_id` of an `intercept` (slice 068). */
  id: string
  owner: WorldSightingOwner
  relation: WorldSightingRelation
  stretches: WorldSightingStretch[]
}

/** `GET /world/sightings` (slice 064 §7): foreign troops in view, polled every `SIGHTINGS_POLL_MS`. */
export interface WorldSightingsDataResponse {
  stacks: WorldSightingStack[]
  movements: WorldSightingMovement[]
}

export type WorldSightingsResponse = GenericResponse<WorldSightingsDataResponse>
