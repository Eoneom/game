import { GenericResponse } from '../../response'

import type { Terrain } from '@server-core/world/value/terrain'

/** Shares of the world against the target proportions of slice 055 §3. */
export interface AdminWorldProportions {
  /** `sea`, `lake`, `drowned_city` of all cells. */
  water: number
  /** The rest are shares of the land. */
  forest: number
  heat: number
  relief: number
  peak: number
  human: number
  marsh: number
  livable: number
  river_mouths: number
  counts: Record<Terrain, number>
}

/** `GET /admin/world` (slices 021 / 055). */
export interface AdminWorldDataResponse {
  seed: number | null
  size: number
  generator_version: number | null
  /** ms */
  generated_at: number | null
  proportions: AdminWorldProportions
}

export type AdminWorldResponse = GenericResponse<AdminWorldDataResponse>
