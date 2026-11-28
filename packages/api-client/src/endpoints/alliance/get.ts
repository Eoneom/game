import { AllianceRole } from '@server-core/alliance/constant/role'
import { GenericResponse } from '../../response'
import { AllianceDetails } from './shared'

export interface AllianceGetRequest {
  alliance_id: string
}

export interface AllianceGetDataResponse extends AllianceDetails {
  member_count: number
  chef: { id: string, name: string } | null
  /** Every member, sorted by role (chef, officers, members) then name (slice 054). */
  members: { player_id: string, name: string, role: AllianceRole }[]
}

export type AllianceGetResponse = GenericResponse<AllianceGetDataResponse>
