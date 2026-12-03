import { GenericResponse } from '../../response'
import { Coordinates } from '../shared/coordinates'

/**
 * `GET /world/territory/passage/:movement_id` (slice 065 §4): the current cell of a movement the viewer got a passage
 * alert for, while it is on the viewer's territory; otherwise `territory:passage-not-visible`.
 */
export interface WorldTerritoryPassageDataResponse {
  coordinates: Coordinates
}

export type WorldTerritoryPassageResponse = GenericResponse<WorldTerritoryPassageDataResponse>
