import { GenericResponse } from '../../response'

export interface LoginRequest {
  player_name: string
  /** Slice 062: 8 to 128 characters. */
  password: string
}

export type LoginResponse = GenericResponse<{
  token: string
}>
