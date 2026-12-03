import { TroopCode } from '@server-core/troop/constant/code'
import { CombatStrategy } from '@server-core/combat/value/combat-strategy'
import { MovementAction } from '@server-core/troop/constant/movement-action'
import { GenericResponse } from '../../../response'
import { Coordinates } from '../../shared/coordinates'
import { Resource } from '../../shared/resource'
import type { Stance } from '@server-core/expedition/constant/stance'
import type { AttackMode } from '@server-core/occupation/constant'

export interface TroopMovementCreateRequest {
  /** A city, an outpost or one of the player's field posts (slice 068: the whole stack replaces the post's slot). */
  origin: Coordinates
  /** Omitted for an `intercept`: the server picks the meeting cell (slice 068 §6.2). */
  destination?: Coordinates
  action: MovementAction
  /** The movement an `intercept` hunts (slice 068). */
  target_movement_id?: string
  combat_strategy?: CombatStrategy
  /** Slice 070: « Piller » ('raid', the default) or « Occuper » toward a city or a permanent outpost. */
  attack_mode?: AttackMode
  troops: {
    code: TroopCode
    count: number
  }[]
  resources?: Resource
  /** Expedition default if the site event times out (slice 049); `careful` when omitted, ignored without a site. */
  site_stance?: Stance
}

interface TroopMovementCreateDataResponse {
  /** The created movement (slice 045: the wizard opens it in the details panel). */
  movement_id: string
  deleted_outpost_id?: string
  /** An `intercept`'s meeting cell and when the target enters it (slice 068). */
  meeting?: { coordinates: Coordinates, meet_at: number }
}

export type TroopMovementCreateResponse = GenericResponse<TroopMovementCreateDataResponse>
