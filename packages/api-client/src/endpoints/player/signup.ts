import { GenericResponse } from '../../response'
import { FactionCode } from '@server-core/faction/constant/code'

export interface SignupRequest {
  player_name: string
  city_name: string
  faction_code: FactionCode
  /** Slice 062: 8 to 128 characters. */
  password: string
}

export type SignupResponse = GenericResponse<{
  player_id: string
  city_id: string
}>
