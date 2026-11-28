import { TroopCode } from '@server-core/troop/constant/code'
import { CombatStrategy } from '@server-core/combat/value/combat-strategy'
import { MovementAction } from '@server-core/troop/constant/movement-action'
import { GenericResponse } from '../../../response'
import { Coordinates } from '../../shared/coordinates'
import { Resource } from '../../shared/resource'
import type { Stance } from '@server-core/expedition/constant/stance'

export interface TroopMovementCreateRequest {
  origin: Coordinates
  destination: Coordinates
  action: MovementAction
  combat_strategy?: CombatStrategy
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
}

export type TroopMovementCreateResponse = GenericResponse<TroopMovementCreateDataResponse>
