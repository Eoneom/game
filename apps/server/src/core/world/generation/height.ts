import { smoothstep } from '#core/world/generation/grid'
import { GradientNoise } from '#core/world/generation/noise'
import { hashSeed } from '#core/world/generation/random'
import {
  OLD_SEA_LEVEL,
  SEA_LEVEL,
} from '#core/world/constant/terrain'

/** Share of the cells under the old sea level (64) and under today's risen sea (72), before lakes and the human layer. */
const OLD_SEA_SHARE = 0.225
const RISEN_SEA_SHARE = 0.29
/** Cells this close to the edge are always deep sea. */
const EDGE_SEA = 4

/**
 * Step 1 (slice 055 §3): fractal noise times a continent mask that falls to sea towards the edges (irregular coast
 * from a warped radial mask), plus ridged noise for mountain ranges where a low-frequency mask allows them.
 * Returns raw heights (arbitrary scale, higher is higher).
 */
export const buildHeight = ({
  seed,
  size,
}: {
  seed: number
  size: number
}): Float32Array => {
  const base = new GradientNoise(hashSeed(seed, 'height'))
  const warp = new GradientNoise(hashSeed(seed, 'warp'))
  const coast = new GradientNoise(hashSeed(seed, 'coast'))
  const ridges = new GradientNoise(hashSeed(seed, 'ridges'))
  const ranges = new GradientNoise(hashSeed(seed, 'ranges'))
  const height = new Float32Array(size * size)
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const u = (x + 0.5) / size
      const v = (y + 0.5) / size
      const wu = u + 0.16 * warp.fbm(u * 1.6, v * 1.6, 4)
      const wv = v + 0.16 * warp.fbm(u * 1.6 + 5.2, v * 1.6 + 1.3, 4)
      const dx = (wu - 0.5) * 2
      const dy = (wv - 0.5) * 2
      const square = Math.pow(Math.pow(Math.abs(dx), 2.2) + Math.pow(Math.abs(dy), 2.2), 1 / 2.2)
      const radial = square + 0.6 * coast.fbm(u * 1.7 + 11, v * 1.7 + 7, 6, 0.62)
      const mask = 1 - smoothstep(0.5, 0.95, radial)
      const relief = base.fbm(wu * 4.5, wv * 4.5, 6)
      const range_mask = smoothstep(0, 0.4, ranges.fbm(u * 2 + 3, v * 2 + 9, 3))
      const ridge = ridges.ridged(wu * 2.8, wv * 2.8, 6)
      const dome = 1 - smoothstep(0, 1, radial)
      let value = mask * 0.6 + dome * 0.2 + relief * 0.26 + ridge * ridge * ridge * range_mask * mask * 1.6 - (1 - mask) * 0.3
      const edge = Math.min(x, y, size - 1 - x, size - 1 - y)
      if (edge < EDGE_SEA * 3) {
        value -= (1 - edge / (EDGE_SEA * 3)) * 0.6
      }
      height[y * size + x] = value
    }
  }
  return height
}

/**
 * Altitude 0–255 from raw heights (slice 055 vocabulary): the lowest `OLD_SEA_SHARE` of the cells lie under the old
 * sea level (64), up to `RISEN_SEA_SHARE` under today's (72); the rest spreads linearly to 255.
 */
export const normaliseAltitude = (height: Float32Array): Float32Array => {
  const sorted = Float32Array.from(height).sort()
  const at = (q: number) => sorted[Math.min(sorted.length - 1, Math.floor(q * (sorted.length - 1)))]
  const min = sorted[0]
  const old_sea = at(OLD_SEA_SHARE)
  const risen = at(RISEN_SEA_SHARE)
  const max = sorted[sorted.length - 1]
  const altitude = new Float32Array(height.length)
  for (let index = 0; index < height.length; index += 1) {
    const value = height[index]
    let result: number
    if (value < old_sea) {
      result = ((value - min) / Math.max(1e-6, old_sea - min)) * OLD_SEA_LEVEL
    } else if (value < risen) {
      result = OLD_SEA_LEVEL + ((value - old_sea) / Math.max(1e-6, risen - old_sea)) * (SEA_LEVEL - OLD_SEA_LEVEL)
    } else {
      result = SEA_LEVEL + ((value - risen) / Math.max(1e-6, max - risen)) * (255 - SEA_LEVEL)
    }
    altitude[index] = Math.min(255, Math.max(0, result))
  }
  return altitude
}

/** Cells near the border are deep sea whatever the noise gave. */
export const isEdge = (size: number, index: number): boolean => {
  const x = index % size
  const y = Math.floor(index / size)
  return Math.min(x, y, size - 1 - x, size - 1 - y) < EDGE_SEA
}
