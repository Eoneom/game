import { GenericResponse } from '../../response'
import { Coordinates } from '../shared/coordinates'

export interface OutpostAbandonRequest {
  outpost_id: string
}

/** `POST /outpost/:outpost_id/abandon` (slice 058): the troops' way home, `null` when nobody was on the outpost. */
export interface OutpostAbandonDataResponse {
  outpost_id: string
  movement_id: string | null
  destination: Coordinates | null
}

export type OutpostAbandonResponse = GenericResponse<OutpostAbandonDataResponse>
