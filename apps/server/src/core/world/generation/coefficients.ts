import { neighbourIndex } from '#core/world/generation/grid'
import {
  cellUnit,
  hashSeed,
} from '#core/world/generation/random'
import {
  COEFFICIENT_NOISE,
  MAX_COEFFICIENT,
  MIN_COEFFICIENT,
  RIVER_MUSHROOM_BONUS,
  RIVER_WATER_BONUS,
  ROAD_PLASTIC_BONUS,
  SHORE_WATER_BONUS,
  TERRAIN_COEFFICIENTS,
  UNDERGROUND_MUSHROOM_BONUS,
} from '#core/world/constant/terrain'
import {
  Feature,
  hasFeature,
} from '#core/world/value/feature'
import {
  Terrain,
  TERRAIN_IDS,
} from '#core/world/value/terrain'

interface CellCoefficients {
  plastic: number
  mushroom: number
  water: number
  solar: number
}

const clamp = (value: number) => Math.round(Math.min(MAX_COEFFICIENT, Math.max(MIN_COEFFICIENT, value)) * 1000) / 1000

/**
 * Coefficients of one cell (slice 055 §6): the terrain row, the feature modifiers (river, shore, underground, road),
 * then a seeded noise in ±0.1 per coefficient (`noise` values in [0, 1)), clamped to [0.5, 2.0].
 */
export const cellCoefficients = ({
  terrain,
  features,
  shore,
  noise,
}: {
  terrain: Terrain
  features: number
  /** Next to a lake or sea cell. */
  shore: boolean
  noise: CellCoefficients
}): CellCoefficients => {
  const base = TERRAIN_COEFFICIENTS[terrain]
  const river = hasFeature(features, Feature.RIVER)
  const jitter = (unit: number) => (unit * 2 - 1) * COEFFICIENT_NOISE
  return {
    plastic: clamp(base.plastic + (hasFeature(features, Feature.ROAD) ? ROAD_PLASTIC_BONUS : 0) + jitter(noise.plastic)),
    mushroom: clamp(base.mushroom
      + (river ? RIVER_MUSHROOM_BONUS : 0)
      + (hasFeature(features, Feature.UNDERGROUND) ? UNDERGROUND_MUSHROOM_BONUS : 0)
      + jitter(noise.mushroom)),
    water: clamp(base.water + (river ? RIVER_WATER_BONUS : 0) + (shore ? SHORE_WATER_BONUS : 0) + jitter(noise.water)),
    solar: clamp(base.solar + jitter(noise.solar)),
  }
}

/** Step 12 (slice 055 §3): the coefficients of every cell. */
export const buildCoefficients = ({
  seed,
  size,
  terrain,
  features,
}: {
  seed: number
  size: number
  terrain: Uint8Array
  features: Uint8Array
}): { plastic: Float64Array, mushroom: Float64Array, water: Float64Array, solar: Float64Array } => {
  const total = size * size
  const plastic = new Float64Array(total)
  const mushroom = new Float64Array(total)
  const water = new Float64Array(total)
  const solar = new Float64Array(total)
  const seeds = {
    plastic: hashSeed(seed, 'plastic'),
    mushroom: hashSeed(seed, 'mushroom'),
    water: hashSeed(seed, 'water'),
    solar: hashSeed(seed, 'solar'),
  }
  for (let index = 0; index < total; index += 1) {
    let shore = false
    for (let direction = 0; direction < 8 && !shore; direction += 1) {
      const neighbour = neighbourIndex(size, index, direction)
      const id = neighbour >= 0 ? TERRAIN_IDS[terrain[neighbour]] : null
      shore = id === Terrain.LAKE || id === Terrain.SEA
    }
    const coefficients = cellCoefficients({
      terrain: TERRAIN_IDS[terrain[index]],
      features: features[index],
      shore,
      noise: {
        plastic: cellUnit(seeds.plastic, index),
        mushroom: cellUnit(seeds.mushroom, index),
        water: cellUnit(seeds.water, index),
        solar: cellUnit(seeds.solar, index),
      },
    })
    plastic[index] = coefficients.plastic
    mushroom[index] = coefficients.mushroom
    water[index] = coefficients.water
    solar[index] = coefficients.solar
  }
  return {
    plastic,
    mushroom,
    water,
    solar,
  }
}
