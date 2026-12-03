import { Factory } from '#adapter/factory'
import { GenericQuery } from '#query/generic'
import { WorldCellCache } from '#app/query/world/world-cells'
import { UNKNOWN_TERRAIN_INDEX } from '#core/world/fog/constant'
import { MAP_CELL_COUNT } from '#core/world/fog/knowledge'
import { WORLD_SIZE } from '#core/world/constant/size'
import {
  TERRAIN_IDS,
  type Terrain,
} from '#core/world/value/terrain'

interface WorldTerrainQueryRequest {
  player_id: string
}

interface WorldTerrainData {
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
  /** Terrain index of an Inconnu cell (slice 064). */
  unknown_index: number
}

interface WorldTerrainQueryResponse {
  /** World key and knowledge key: the ETag (slice 064 §6). */
  key: string
  /** Builds the masked document; only called when the key is not cached. */
  load: () => Promise<WorldTerrainData>
}

const base64 = (bytes: Uint8Array): string => Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('base64')

/**
 * The terrain of the world as the viewer knows it (slices 044 / 055 / 064): Inconnu cells get the terrain index
 * `UNKNOWN_TERRAIN_INDEX`, altitude 0 and no feature. The key is read first (one revision read per member) so an
 * unchanged map answers 304 without loading any bitmap.
 */
export class WorldTerrainQuery extends GenericQuery<WorldTerrainQueryRequest, WorldTerrainQueryResponse> {
  constructor() {
    super({ name: 'world:terrain:get' })
  }

  protected async get({ player_id }: WorldTerrainQueryRequest): Promise<WorldTerrainQueryResponse> {
    const fog = Factory.getFogPort()
    const [
      world,
      knowledge_key,
    ] = await Promise.all([
      WorldCellCache.get(this.repository),
      fog.knowledgeKey(player_id),
    ])
    const seed = world.info?.seed ?? 0
    const generator_version = world.info?.generator_version ?? 0
    const road_revision = world.info?.road_revision ?? 0
    return {
      key: `${seed}:${generator_version}:${road_revision}:${knowledge_key}`,
      load: async () => {
        const knowledge = await fog.knownCells(player_id)
        let terrain = world.terrain
        let altitude = world.altitude
        let features = world.features
        if (knowledge) {
          terrain = new Uint8Array(MAP_CELL_COUNT).fill(UNKNOWN_TERRAIN_INDEX)
          altitude = new Uint8Array(MAP_CELL_COUNT)
          features = new Uint8Array(MAP_CELL_COUNT)
          for (const index of knowledge.indices()) {
            terrain[index] = world.terrain[index]
            altitude[index] = world.altitude[index]
            features[index] = world.features[index]
          }
        }
        return {
          size: WORLD_SIZE,
          seed,
          generator_version,
          road_revision,
          terrain: base64(terrain),
          altitude: base64(altitude),
          features: base64(features),
          terrain_ids: [ ...TERRAIN_IDS ],
          unknown_index: UNKNOWN_TERRAIN_INDEX,
        }
      },
    }
  }
}
