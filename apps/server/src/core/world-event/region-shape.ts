import type { Coordinates } from '../world/value/coordinates'
import { DRIFT_LOBE_TURN_MAX } from './constant/rules'
import { seededUnit } from './seed'

/**
 * Organic outline of an environmental region (slice 053: « Brume », « Tempête radioactive »): a lobed blob around the
 * centre instead of a square. The outline gives a radius per angle, `mean × (1 + Σ a_k × cos(k × θ + φ_k))`, seeded by
 * the centre and the radius only, so the server's membership test and the map's drawing agree without storing a shape.
 * A drifting region (slice 071) keeps the seed of its start centre and turns its lobes with the distance travelled.
 * Shared with the web through `@server-core`.
 */

export interface ShapedRegion {
  center: Coordinates
  radius: number
  /** The outline's seed (slice 071): the start centre and radius of a drifting region; the region itself when absent. */
  seed?: { center: Coordinates, radius: number }
  /** Radii travelled since the start (slice 071): each lobe turns by `w_k × turn`. 0 when absent. */
  turn?: number
}

/** Mean radius factor: a disc of `radius × 2 / √π` covers about the area of the old `(2r + 1)²` square. */
const MEAN_RADIUS_FACTOR = 2 / Math.sqrt(Math.PI)

/** Low harmonics make the lobes and the overall elongation, the high ones a ragged, cloud-like edge. */
const HARMONICS: readonly { order: number, amplitude: number }[] = [
  {
    order: 2,
    amplitude: 0.14,
  },
  {
    order: 3,
    amplitude: 0.1,
  },
  {
    order: 4,
    amplitude: 0.06,
  },
  {
    order: 6,
    amplitude: 0.035,
  },
  {
    order: 9,
    amplitude: 0.02,
  },
]

/** The farthest the outline can reach, in radii: bounds for overlap checks and candidate scans. */
export const REGION_EXTENT_FACTOR = MEAN_RADIUS_FACTOR * (1 + HARMONICS.reduce((sum, harmonic) => sum + harmonic.amplitude, 0))

interface Harmonic {
  order: number
  amplitude: number
  phase: number
  /** Phase turn per radius travelled, in [−DRIFT_LOBE_TURN_MAX, DRIFT_LOBE_TURN_MAX] (slice 071 §1.3). */
  turn_rate: number
}

const harmonics_cache = new Map<string, Harmonic[]>()

const harmonicsOf = (region: ShapedRegion): Harmonic[] => {
  const seed = region.seed ?? region
  const key = `${seed.center.x}:${seed.center.y}:${seed.radius}`
  const cached = harmonics_cache.get(key)
  if (cached) {
    return cached
  }
  const computed = HARMONICS.map(({ order, amplitude }) => ({
    order,
    // Each lobe keeps 60 to 100 % of its amplitude, so no two regions share a silhouette.
    amplitude: amplitude * (0.6 + 0.4 * seededUnit(`region:${key}:amplitude:${order}`)),
    phase: 2 * Math.PI * seededUnit(`region:${key}:phase:${order}`),
    turn_rate: (2 * seededUnit(`region:${key}:turn:${order}`) - 1) * DRIFT_LOBE_TURN_MAX,
  }))
  if (harmonics_cache.size >= 256) {
    harmonics_cache.clear()
  }
  harmonics_cache.set(key, computed)
  return computed
}

/** Distance from the centre to the outline at `angle` (radians, world axes: x east, y north), in cells. */
export const regionBoundary = (region: ShapedRegion, angle: number): number => {
  const turn = region.turn ?? 0
  let factor = 1
  for (const { order, amplitude, phase, turn_rate } of harmonicsOf(region)) {
    factor += amplitude * Math.cos(order * angle + phase + turn_rate * turn)
  }
  return region.radius * MEAN_RADIUS_FACTOR * factor
}

/** The cell's centre lies inside the outline (the centre cell always does). World edges are the caller's concern. */
export const regionShapeContains = (region: ShapedRegion, cell: Coordinates): boolean => {
  const dx = cell.x - region.center.x
  const dy = cell.y - region.center.y
  if (dx === 0 && dy === 0) {
    return true
  }
  const distance = Math.hypot(dx, dy)
  if (distance > region.radius * REGION_EXTENT_FACTOR) {
    return false
  }
  return distance <= regionBoundary(region, Math.atan2(dy, dx))
}

/** The outline as a closed polygon in world coordinates (cell centres are whole numbers), for drawing. */
export const regionOutline = (region: ShapedRegion, steps = 96): Coordinates[] => {
  const points: Coordinates[] = []
  for (let step = 0; step < steps; step += 1) {
    const angle = (2 * Math.PI * step) / steps
    const distance = regionBoundary(region, angle)
    points.push({
      x: region.center.x + distance * Math.cos(angle),
      y: region.center.y + distance * Math.sin(angle),
    })
  }
  return points
}
