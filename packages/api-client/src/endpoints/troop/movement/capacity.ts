import { GenericResponse } from '../../../response'

export interface TroopMovementCapacityDataResponse {
  /** Movements the player currently owns (every action) plus their reconnaissances (slice 064). */
  used: number
  /** Of `used`, the reconnaissances in place (« dont 2 en reconnaissance »). */
  posts: number
  /** `5 + Σ command_center level` over the player's cities. */
  limit: number
}

export type TroopMovementCapacityResponse = GenericResponse<TroopMovementCapacityDataResponse>
