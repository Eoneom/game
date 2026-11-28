import { GenericQuery } from '#query/generic'
import { WorldCellCache } from '#app/query/world/world-cells'
import { WORLD_SIZE } from '#core/world/constant/size'
import {
  TERRAIN_IDS,
  type Terrain,
} from '#core/world/value/terrain'

interface WorldTerrainQueryResponse {
  size: number
  seed: number
  generator_version: number
  /** Roads laid by « Tracer une route » (slice 056): part of the cache key. */
  road_revision: number
  /** base64 of one byte per cell, row-major (y then x): terrain index, altitude, feature flags. */
  terrain: string
  altitude: string
  features: string
  terrain_ids: Terrain[]
}

const base64 = (bytes: Uint8Array): string => Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('base64')

/** Static terrain of the whole world (slices 044 / 055), not secret: every viewport already exposed it (slice 005). */
export class WorldTerrainQuery extends GenericQuery<void, WorldTerrainQueryResponse> {
  constructor() {
    super({ name: 'world:terrain:get' })
  }

  protected async get(): Promise<WorldTerrainQueryResponse> {
    const world = await WorldCellCache.get(this.repository)
    return {
      size: WORLD_SIZE,
      seed: world.info?.seed ?? 0,
      generator_version: world.info?.generator_version ?? 0,
      road_revision: world.info?.road_revision ?? 0,
      terrain: base64(world.terrain),
      altitude: base64(world.altitude),
      features: base64(world.features),
      terrain_ids: [ ...TERRAIN_IDS ],
    }
  }
}
