import type { FactionCode } from '@server-core/faction/constant/code'
import { GenericResponse } from '../../response'

/** A territory owner as the viewer sees them (slice 065); `relation` is the marker relation of slice 044. */
export interface WorldTerritoryOwner {
  player_id: string
  name: string
  alliance_tag: string | null
  faction_code: FactionCode
  relation: 'mine' | 'ally' | 'system' | 'faction' | 'enemy'
}

/** `[y, x_start, x_end, owner_index]`: consecutive cells of one owner on one row. */
export type WorldTerritoryRow = [number, number, number, number]

/** `GET /world/territory` (slice 065 §6): the claimed cells in bounds the viewer may see, run-length encoded by row. */
export interface WorldTerritoryDataResponse {
  owners: WorldTerritoryOwner[]
  rows: WorldTerritoryRow[]
}

export type WorldTerritoryResponse = GenericResponse<WorldTerritoryDataResponse>
