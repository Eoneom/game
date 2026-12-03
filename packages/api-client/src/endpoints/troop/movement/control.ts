import type { CombatStrategy } from '@server-core/combat/value/combat-strategy'
import type { Stance } from '@server-core/expedition/constant/stance'
import type { MovementAction } from '@server-core/troop/constant/movement-action'
import type { GenericResponse } from '../../../response'
import type { Coordinates } from '../../shared/coordinates'

/** `POST /troop/movement/:movement_id/halt` (slice 068 §3). */
export interface TroopMovementHaltRequest {
  movement_id: string
}

export interface TroopMovementHaltDataResponse {
  /** The post the troops now stand in; `null` when they joined a settlement. */
  post_id: string | null
  /** `post`: a field post (new or merged); `garrison`: one of the player's settlements; `host`: the troops went back to their departure. */
  joined: 'post' | 'garrison' | 'host'
  coordinates: Coordinates
}

export type TroopMovementHaltResponse = GenericResponse<TroopMovementHaltDataResponse>

/** `POST /troop/movement/:movement_id/redirect`: « Modifier » (slice 068 §5). */
export interface TroopMovementRedirectRequest {
  movement_id: string
  /** Omitted for an \`intercept\`: the server picks the meeting cell. */
  destination?: Coordinates
  /** The new order; the movement's current one when omitted. */
  action?: MovementAction
  combat_strategy?: CombatStrategy
  site_stance?: Stance
  target_movement_id?: string
}

export interface TroopMovementRedirectDataResponse {
  movement_id: string
  arrive_at: number
  /** Turn points of the new leg, from the current cell to the destination. */
  path: [number, number][]
  meeting?: { coordinates: Coordinates, meet_at: number }
}

export type TroopMovementRedirectResponse = GenericResponse<TroopMovementRedirectDataResponse>
