import {
  classifyBiomes, slopeOf 
} from '#core/world/generation/biome'
import { buildClimate } from '#core/world/generation/climate'
import { buildCoefficients } from '#core/world/generation/coefficients'
import { connectLand } from '#core/world/generation/connectivity'
import { erode } from '#core/world/generation/erosion'
import {
  components,
  neighbourIndex,
} from '#core/world/generation/grid'
import {
  buildHeight,
  isEdge,
  normaliseAltitude,
} from '#core/world/generation/height'
import { buildHydrology } from '#core/world/generation/hydrology'
import { placeHumanLayer } from '#core/world/generation/human'
import { traceRivers } from '#core/world/generation/rivers'
import { isLivableTerrain } from '#core/world/constant/terrain'
import { FEATURE_BITS } from '#core/world/value/feature'
import {
  TERRAIN_GROUP,
  TERRAIN_IDS,
  Terrain,
  isWaterTerrain,
} from '#core/world/value/terrain'

/** Bumped whenever the same seed would give another world. Stored with the seed (slice 055 §10). */
const GENERATOR_VERSION = 1

/** One generation (slice 055 §3): typed arrays in row-major order, index = (y − 1) × size + (x − 1). */
export interface GeneratedWorld {
  seed: number
  size: number
  generator_version: number
  /** Index into `TERRAIN_IDS`. */
  terrain: Uint8Array
  /** 0–255. */
  altitude: Uint8Array
  /** `Feature` bit flags. */
  features: Uint8Array
  plastic: Float64Array
  mushroom: Float64Array
  water: Float64Array
  solar: Float64Array
}

/** Pure and deterministic generation of a continent (slice 055 §3): same seed and version → same world. */
export class WorldGenerator {
  static generate({
    seed,
    size,
  }: {
    seed: number
    size: number
  }): GeneratedWorld {
    const edge = (index: number) => isEdge(size, index)
    const height = buildHeight({
      seed,
      size,
    })
    erode({
      height,
      size,
    })
    const raw_altitude = normaliseAltitude(height)
    const hydrology = buildHydrology({
      altitude: raw_altitude,
      size,
      isEdge: edge,
    })
    const altitude_float = hydrology.filled
    const river = traceRivers({
      hydrology,
      size,
    })
    const climate = buildClimate({
      seed,
      size,
      altitude: altitude_float,
      isSea: index => hydrology.ocean[index] === 1,
      isLake: index => hydrology.lake[index] === 1,
      isRiver: index => river[index] === 1,
    })
    const {
      terrain,
      features,
    } = classifyBiomes({
      seed,
      size,
      altitude: altitude_float,
      hydrology,
      river,
      climate,
    })
    placeHumanLayer({
      seed,
      size,
      terrain,
      features,
      altitude: altitude_float,
      slope: slopeOf(altitude_float, size),
      hydrology,
    })
    // Sinking an island can leave drowned streets cut off: a second pass fords or sinks them too.
    for (let pass = 0; pass < 3 && connectLand({
      size,
      terrain,
      features,
    }) > 0; pass += 1) {
      // Repeat until nothing changes.
    }
    const altitude = new Uint8Array(size * size)
    for (let index = 0; index < altitude.length; index += 1) {
      altitude[index] = Math.min(255, Math.max(0, Math.round(altitude_float[index])))
    }
    return {
      seed,
      size,
      generator_version: GENERATOR_VERSION,
      terrain,
      altitude,
      features,
      ...buildCoefficients({
        seed,
        size,
        terrain,
        features,
      }),
    }
  }
}

/** Shares of a generated world, checked against the target proportions of slice 055 §3. */
export interface WorldProportions {
  /** `sea`, `lake`, `drowned_city` of all cells. */
  water: number
  /** The rest are shares of the land (cells that are not water). */
  forest: number
  heat: number
  relief: number
  peak: number
  human: number
  marsh: number
  livable: number
  /** Distinct river mouths on the sea. */
  river_mouths: number
  /** Cells per terrain. */
  counts: Record<Terrain, number>
}

export const measureWorld = ({
  size,
  terrain,
  features,
}: Pick<GeneratedWorld, 'size' | 'terrain' | 'features'>): WorldProportions => {
  const total = size * size
  const counts = Object.fromEntries(TERRAIN_IDS.map(id => [
    id,
    0,
  ])) as Record<Terrain, number>
  let water = 0
  let heat = 0
  let relief = 0
  let human = 0
  let livable = 0
  for (let index = 0; index < total; index += 1) {
    const id = TERRAIN_IDS[terrain[index]]
    counts[id] += 1
    if (isWaterTerrain(id)) {
      water += 1
      continue
    }
    const group = TERRAIN_GROUP[id]
    heat += group === 'heat' ? 1 : 0
    relief += group === 'relief' ? 1 : 0
    human += group === 'human' ? 1 : 0
    livable += isLivableTerrain(id) ? 1 : 0
  }
  const land = Math.max(1, total - water)
  const sea = TERRAIN_IDS.indexOf(Terrain.SEA)
  const mouths = components(size, index => {
    if (!(features[index] & FEATURE_BITS.river)) {
      return false
    }
    for (let direction = 0; direction < 8; direction += 1) {
      const neighbour = neighbourIndex(size, index, direction)
      if (neighbour >= 0 && terrain[neighbour] === sea) {
        return true
      }
    }
    return false
  }, true)
  const share = (count: number, of: number) => Math.round((count / of) * 10000) / 10000
  return {
    water: share(water, total),
    forest: share(counts[Terrain.FOREST], land),
    heat: share(heat, land),
    relief: share(relief, land),
    peak: share(counts[Terrain.PEAK], land),
    human: share(human, land),
    marsh: share(counts[Terrain.MARSH], land),
    livable: share(livable, land),
    river_mouths: mouths.sizes.length,
    counts,
  }
}
