import type { GenericResponse } from '../../response'
import type { Coordinates } from '../shared/coordinates'
import type { CombatStrategy } from '@server-core/combat/value/combat-strategy'
import type {
  OccupationPolicy,
  TributeStock,
} from '@server-core/occupation/constant'
import type { OccupationView } from '@server-core/occupation/view'
import type { TroopCode } from '@server-core/troop/constant/code'

/** `GET /occupation` (slice 070 §10): the player's occupations, as occupier and as owner. */
export type OccupationListResponse = GenericResponse<{ occupations: OccupationView[] }>

/** `GET /occupation/:id`, and the answer of every change. */
export type OccupationResponse = GenericResponse<{ occupation: OccupationView }>

export interface OccupationPolicyRequest {
  policy: OccupationPolicy
}

export interface OccupationStrategyRequest {
  combat_strategy: CombatStrategy
}

/** « Rapatrier le tribut »: carriers of the garrison toward an own city or permanent outpost. */
export interface OccupationHaulRequest {
  troops: { code: TroopCode, count: number }[]
  destination: Coordinates
}

export type OccupationHaulResponse = GenericResponse<{ movement_id: string, hauled: TributeStock }>

/** « Retirer la garnison »: every troop goes home (`destination`, or the nearest own home). */
export interface OccupationWithdrawRequest {
  destination?: Coordinates | null
}

export type OccupationWithdrawResponse = GenericResponse<{ withdrawn: true }>

/** « Se révolter » (owner). */
export interface OccupationRevoltRequest {
  combat_strategy: CombatStrategy
}

export type OccupationRevoltResponse = GenericResponse<{ battle_id: string, insurgents_won: boolean }>
