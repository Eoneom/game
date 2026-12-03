import { GenericResponse } from '../../response'

/** `POST /admin/territory/rebuild` (slice 065 §7): the whole table rebuilt from the settlements. */
export interface AdminTerritoryRebuildDataResponse {
  cells: number
  players: number
}

export type AdminTerritoryRebuildResponse = GenericResponse<AdminTerritoryRebuildDataResponse>
