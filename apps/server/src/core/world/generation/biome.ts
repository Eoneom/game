import type { Climate } from '#core/world/generation/climate'
import {
  components,
  distanceFrom,
  neighbourIndex,
  quantile,
} from '#core/world/generation/grid'
import type { Hydrology } from '#core/world/generation/hydrology'
import { GradientNoise } from '#core/world/generation/noise'
import { hashSeed } from '#core/world/generation/random'
import { SEA_LEVEL } from '#core/world/constant/terrain'
import { FEATURE_BITS } from '#core/world/value/feature'
import {
  Terrain,
  terrainIndex,
} from '#core/world/value/terrain'

/** Shares of the land each class aims at before the human layer takes its 8 % (slice 055 §3 target proportions). */
const PEAK_SHARE = 0.017
const MOUNTAIN_SHARE = 0.065
const HILLS_SHARE = 0.125
const MARSH_SHARE = 0.072
const HEAT_SHARE = 0.27
const FOREST_SHARE = 0.03
const DEAD_FOREST_SHARE = 0.05
/** Share of the lakes (hottest and driest first) that dried into salt flats. */
const SALT_LAKE_SHARE = 0.25
/** Within the heat group: the hottest-driest share becomes dunes, the next desert, the rest scorched plain. */
const DUNES_SHARE_OF_HEAT = 0.17
const DESERT_SHARE_OF_HEAT = 0.33

const T = {
  sea: terrainIndex(Terrain.SEA),
  lake: terrainIndex(Terrain.LAKE),
  marsh: terrainIndex(Terrain.MARSH),
  plain: terrainIndex(Terrain.PLAIN),
  scrub: terrainIndex(Terrain.SCRUB),
  scorched: terrainIndex(Terrain.SCORCHED_PLAIN),
  desert: terrainIndex(Terrain.DESERT),
  dunes: terrainIndex(Terrain.DUNES),
  salt: terrainIndex(Terrain.SALT_FLAT),
  forest: terrainIndex(Terrain.FOREST),
  dead_forest: terrainIndex(Terrain.DEAD_FOREST),
  hills: terrainIndex(Terrain.HILLS),
  mountain: terrainIndex(Terrain.MOUNTAIN),
  peak: terrainIndex(Terrain.PEAK),
}

/** Largest altitude difference with a neighbour. */
export const slopeOf = (altitude: Float32Array, size: number): Float32Array => {
  const slope = new Float32Array(size * size)
  for (let index = 0; index < slope.length; index += 1) {
    let max = 0
    for (let direction = 0; direction < 8; direction += 1) {
      const neighbour = neighbourIndex(size, index, direction)
      if (neighbour >= 0) {
        max = Math.max(max, Math.abs(altitude[index] - altitude[neighbour]))
      }
    }
    slope[index] = max
  }
  return slope
}

/** Indices of the `count` selected cells with the highest score. */
const top = (count: number, selected: (index: number) => boolean, score: (index: number) => number, total: number): number[] => {
  if (count <= 0) {
    return []
  }
  const picked: number[] = []
  for (let index = 0; index < total; index += 1) {
    if (selected(index)) {
      picked.push(index)
    }
  }
  const scores = new Float64Array(total)
  for (const index of picked) {
    scores[index] = score(index)
  }
  picked.sort((a, b) => scores[b] - scores[a])
  return picked.slice(0, Math.floor(count))
}

/**
 * Steps 3 (flooded coast), 8 (dry rivers) and 9 (biome classification) of slice 055 §3. The class thresholds are
 * quantiles of this world's climate, so every seed lands near the target proportions: relief by altitude and slope,
 * marsh in the wettest lowland and deltas, the heat group where it is hottest and driest, the rare last forests only
 * where it is cool and wet, dead forests where it is warm but once wooded, then scrub and plain.
 */
export const classifyBiomes = ({
  seed,
  size,
  altitude,
  hydrology,
  river,
  climate,
}: {
  seed: number
  size: number
  altitude: Float32Array
  hydrology: Hydrology
  river: Uint8Array
  climate: Climate
}): { terrain: Uint8Array, features: Uint8Array } => {
  const total = size * size
  const terrain = new Uint8Array(total).fill(T.plain)
  const features = new Uint8Array(total)
  const assigned = new Uint8Array(total)
  const {
    temperature, moisture 
  } = climate
  const wet = new GradientNoise(hashSeed(seed, 'flooded'))

  const set = (index: number, value: number) => {
    terrain[index] = value
    assigned[index] = 1
  }
  const isDryLand = (index: number) => !hydrology.ocean[index] && !hydrology.flooded[index] && !hydrology.lake[index]

  const river_distance = distanceFrom(size, index => river[index] === 1, 4)
  const land_distance = distanceFrom(size, isDryLand, 3)
  for (let index = 0; index < total; index += 1) {
    if (hydrology.ocean[index]) {
      set(index, T.sea)
    } else if (hydrology.lake[index]) {
      set(index, T.lake)
    } else if (hydrology.flooded[index]) {
      const x = (index % size) / size
      const y = Math.floor(index / size) / size
      const marshy = river_distance[index] <= 2 || (land_distance[index] <= 1 && wet.fbm(x * 9, y * 9, 3) > 0.1)
      set(index, marshy ? T.marsh : T.sea)
    }
  }

  let land = 0
  for (let index = 0; index < total; index += 1) {
    if (isDryLand(index)) {
      land += 1
    }
  }
  const hot = quantile(temperature, isDryLand, 0.7)
  const dry = quantile(moisture, isDryLand, 0.35)
  const median_temperature = quantile(temperature, isDryLand, 0.5)
  const wet_moisture = quantile(moisture, isDryLand, 0.55)

  // Step 8: rivers of hot, dry zones dried out; their lakes became salt flats.
  for (let index = 0; index < total; index += 1) {
    if (!river[index] || hydrology.ocean[index]) {
      continue
    }
    if (temperature[index] > hot && moisture[index] < dry) {
      features[index] |= FEATURE_BITS.dry_riverbed
    } else {
      features[index] |= FEATURE_BITS.river
    }
  }
  const lakes = components(size, index => hydrology.lake[index] === 1, true)
  const lake_climate = lakes.sizes.map(() => ({
    temperature: 0,
    moisture: 0,
  }))
  for (let index = 0; index < total; index += 1) {
    const label = lakes.labels[index]
    if (label >= 0) {
      lake_climate[label].temperature += temperature[index]
      lake_climate[label].moisture += moisture[index]
    }
  }
  // The hottest-driest quarter of the lakes in warm zones dried out (their own shores are cooled by the water).
  const dryness = lake_climate.map((climate, label) => (climate.temperature - 0.85 * climate.moisture) / lakes.sizes[label])
  const dried = new Set(dryness
    .map((value, label) => ({
      value,
      label,
    }))
    .filter(({ label }) => lake_climate[label].temperature / lakes.sizes[label] > median_temperature - 0.05)
    .sort((a, b) => b.value - a.value)
    .slice(0, Math.ceil(lakes.sizes.length * SALT_LAKE_SHARE))
    .map(({ label }) => label))
  for (let index = 0; index < total; index += 1) {
    if (dried.has(lakes.labels[index])) {
      set(index, T.salt)
    }
  }

  // Relief by altitude and slope.
  const slope = slopeOf(altitude, size)
  const relief_score = (index: number) => altitude[index] + slope[index] * 1.2
  const relief = top(Math.round(land * (PEAK_SHARE + MOUNTAIN_SHARE + HILLS_SHARE)), isDryLand, relief_score, total)
  relief.forEach((index, rank) => {
    if (rank < land * PEAK_SHARE && !river[index]) {
      set(index, T.peak)
    } else if (rank < land * (PEAK_SHARE + MOUNTAIN_SHARE)) {
      set(index, T.mountain)
    } else {
      set(index, T.hills)
    }
  })

  // Deltas: rivers widen into marsh at the coast.
  for (let index = 0; index < total; index += 1) {
    if (!(features[index] & FEATURE_BITS.river)) {
      continue
    }
    let mouth = false
    for (let direction = 0; direction < 8; direction += 1) {
      const neighbour = neighbourIndex(size, index, direction)
      if (neighbour >= 0 && terrain[neighbour] === T.sea) {
        mouth = true
      }
    }
    if (!mouth) {
      continue
    }
    const cx = index % size
    const cy = Math.floor(index / size)
    for (let dy = -2; dy <= 2; dy += 1) {
      for (let dx = -2; dx <= 2; dx += 1) {
        const x = cx + dx
        const y = cy + dy
        if (x < 0 || y < 0 || x >= size || y >= size) {
          continue
        }
        const cell = y * size + x
        if (isDryLand(cell) && !assigned[cell] && altitude[cell] < SEA_LEVEL + 12) {
          set(cell, T.marsh)
        }
      }
    }
  }

  let marsh = 0
  for (let index = 0; index < total; index += 1) {
    if (terrain[index] === T.marsh) {
      marsh += 1
    }
  }
  const free = (index: number) => isDryLand(index) && !assigned[index]
  top(land * MARSH_SHARE - marsh, index => free(index) && altitude[index] < SEA_LEVEL + 45, index => moisture[index] - (altitude[index] - SEA_LEVEL) / 70, total)
    .forEach(index => set(index, T.marsh))

  let salt = 0
  for (let index = 0; index < total; index += 1) {
    if (terrain[index] === T.salt) {
      salt += 1
    }
  }
  const heat = top(land * HEAT_SHARE - salt, free, index => temperature[index] - 0.85 * moisture[index], total)
  heat.forEach((index, rank) => {
    if (rank < heat.length * DUNES_SHARE_OF_HEAT) {
      set(index, T.dunes)
    } else if (rank < heat.length * (DUNES_SHARE_OF_HEAT + DESERT_SHARE_OF_HEAT)) {
      set(index, T.desert)
    } else {
      set(index, T.scorched)
    }
  })

  top(land * FOREST_SHARE, index => free(index) && temperature[index] < median_temperature && moisture[index] > wet_moisture, index => moisture[index] - temperature[index], total)
    .forEach(index => set(index, T.forest))
  top(land * DEAD_FOREST_SHARE, index => free(index) && temperature[index] >= median_temperature, index => moisture[index], total)
    .forEach(index => set(index, T.dead_forest))

  const warm = quantile(temperature, free, 0.55)
  for (let index = 0; index < total; index += 1) {
    if (free(index)) {
      set(index, temperature[index] > warm ? T.scrub : T.plain)
    }
  }
  return {
    terrain,
    features,
  }
}
