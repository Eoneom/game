import {
  distanceFrom,
  DIRECTION_X,
  DIRECTION_Y,
} from '#core/world/generation/grid'
import { GradientNoise } from '#core/world/generation/noise'
import {
  hashSeed,
  seededStream,
} from '#core/world/generation/random'
import { SEA_LEVEL } from '#core/world/constant/terrain'

export interface Climate {
  /** Roughly 0 (cold) to 1 (hot). */
  temperature: Float32Array
  /** Roughly 0 (dry) to 1 (wet). */
  moisture: Float32Array
  /** Prevailing wind direction (one of the 8 grid directions), picked from the seed. */
  wind: number
}

const SHADOW_REACH = 28

/**
 * Steps 6 and 7 (slice 055 §3). Temperature: low-frequency noise, minus a lapse with altitude, cooler near the sea and
 * lakes; no latitude term, so hot and cool zones are patchy. Moisture: noise, plus nearness to sea, lakes and rivers,
 * plus the sea upwind, minus a rain shadow on the lee side of high ground (the wind blows from `wind`).
 */
export const buildClimate = ({
  seed,
  size,
  altitude,
  isSea,
  isLake,
  isRiver,
}: {
  seed: number
  size: number
  altitude: Float32Array
  isSea: (index: number) => boolean
  isLake: (index: number) => boolean
  isRiver: (index: number) => boolean
}): Climate => {
  const total = size * size
  const heat = new GradientNoise(hashSeed(seed, 'temperature'))
  const rain = new GradientNoise(hashSeed(seed, 'moisture'))
  const wind = Math.floor(seededStream(hashSeed(seed, 'wind'))() * 8)
  const sea_distance = distanceFrom(size, isSea, 40)
  const still_water_distance = distanceFrom(size, index => isSea(index) || isLake(index), 16)
  const water_distance = distanceFrom(size, index => isSea(index) || isLake(index) || isRiver(index), 40)
  const temperature = new Float32Array(total)
  const moisture = new Float32Array(total)
  const upwind_x = -DIRECTION_X[wind]
  const upwind_y = -DIRECTION_Y[wind]
  for (let index = 0; index < total; index += 1) {
    const x = index % size
    const y = Math.floor(index / size)
    const u = x / size
    const v = y / size
    const above_sea = Math.max(0, altitude[index] - SEA_LEVEL) / (255 - SEA_LEVEL)
    temperature[index] = 0.55 + 0.42 * heat.fbm(u * 2.2 + 4, v * 2.2 + 2, 4)
      - 0.32 * above_sea
      - 0.12 * Math.max(0, 1 - still_water_distance[index] / 16)

    let barrier = 0
    let sea_upwind = false
    for (let step = 2; step <= SHADOW_REACH; step += 2) {
      const sx = x + upwind_x * step
      const sy = y + upwind_y * step
      if (sx < 0 || sy < 0 || sx >= size || sy >= size) {
        sea_upwind = true
        break
      }
      const upwind = sy * size + sx
      if (isSea(upwind)) {
        sea_upwind = step <= 16
        break
      }
      barrier = Math.max(barrier, altitude[upwind] - altitude[index])
    }
    const shadow = Math.min(1, Math.max(0, barrier / 70))
    moisture[index] = 0.5 + 0.38 * rain.fbm(u * 3.1 + 8, v * 3.1 + 5, 4)
      + 0.22 * Math.max(0, 1 - water_distance[index] / 24)
      + 0.08 * Math.max(0, 1 - sea_distance[index] / 40)
      + (sea_upwind ? 0.06 : 0)
      - 0.4 * shadow
  }
  return {
    temperature,
    moisture,
    wind,
  }
}
