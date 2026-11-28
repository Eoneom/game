import { GenericResponse } from '../../response'

import type { Terrain } from '@server-core/world/value/terrain'

/**
 * `GET /world/terrain` (slices 044 / 055): static terrain of the whole world, downloaded once (gzip, ETag on
 * `seed:generator_version`; immutable under `?key=seed:generator_version`).
 */
export interface WorldTerrainDataResponse {
  /** `WORLD_SIZE`, 400. */
  size: number
  seed: number
  generator_version: number
  /** Roads laid by guild members (slice 056); part of the ETag `seed:generator_version:road_revision`. */
  road_revision: number
  /** base64 of a Uint8Array(size²), row-major from (1, 1): index = (y − 1) × size + (x − 1). Index into `terrain_ids`. */
  terrain: string
  /** base64 of a Uint8Array(size²): altitude 0–255 (sea level 72). */
  altitude: string
  /** base64 of a Uint8Array(size²): `Feature` bit flags (river 1, dry riverbed 2, road 4, bridge 8, dam 16, underground 32). */
  features: string
  /** Index → terrain id. */
  terrain_ids: Terrain[]
}

export type WorldTerrainResponse = GenericResponse<WorldTerrainDataResponse>
