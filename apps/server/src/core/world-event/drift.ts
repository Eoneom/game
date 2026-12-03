import { WORLD_SIZE } from '../world/constant/size'
import type { Coordinates } from '../world/value/coordinates'
import {
  DRIFT_SWAY_AMPLITUDE_RADII,
  DRIFT_SWAY_WAVELENGTH_RADII,
} from './constant/rules'
import {
  REGION_EXTENT_FACTOR,
  regionShapeContains,
  type ShapedRegion,
} from './region-shape'

/**
 * Drifting storms and mists (slice 071 §1): the centre of a region slides from its start centre `S` along a straight
 * track at a constant speed, with a sideways sway, from `starts_at`. The position at any instant is a pure function of
 * the start centre, the radius, the heading, the speed and the start time, so the server and the web compute the same
 * cloud. Pure and shared with the web through `@server-core`: relative imports only.
 */

const HOUR_MS = 60 * 60 * 1000

/** Spacing of the cover samples, in cells of travel (§1.2). */
const COVER_SAMPLE_CELLS = 0.25

/** The drift of a region in real time: heading in degrees (0° north, 90° east), cells per real hour. */
export interface RegionDrift {
  heading: number
  cells_per_hour: number
}

/** The stored drift (`world_event.params_json.drift`): heading in degrees, cells per game hour. */
export interface StoredDrift {
  heading: number
  speed: number
}

/** A region with its stored centre (the start centre when it drifts) and, maybe, its drift. */
export interface DriftingRegion {
  center: Coordinates
  radius: number
  drift?: RegionDrift | null
}

export type CoverWindow = { from: number, to: number }

/** The real-time drift of a stored one: the game-hour speed over the real length of a game hour (`GAME_TIME_SCALE`). */
export const realDrift = (drift: StoredDrift, scale: number): RegionDrift => ({
  heading: drift.heading,
  cells_per_hour: drift.speed * HOUR_MS / Math.max(1, Math.ceil(HOUR_MS / Math.max(1, scale))),
})

/** Heading normalised to [0, 360). */
export const normalizeHeading = (heading: number): number => ((heading % 360) + 360) % 360

const isDrifting = (region: DriftingRegion): region is DriftingRegion & { drift: RegionDrift } =>
  Boolean(region.drift && Number.isFinite(region.drift.heading) && region.drift.cells_per_hour > 0)

/** The heading as a unit vector: `(sin h, cos h)`, so 0° is north (y grows) and 90° east (x grows). */
const direction = (heading: number): Coordinates => {
  const radians = (heading * Math.PI) / 180
  return {
    x: Math.sin(radians),
    y: Math.cos(radians),
  }
}

/** Sway amplitude `A` (a quarter radius), 0 for a static region. */
export const swayAmplitude = (region: DriftingRegion): number => isDrifting(region) ? DRIFT_SWAY_AMPLITUDE_RADII * region.radius : 0

/** Real speed in cells per real millisecond, 0 for a static region. */
export const driftSpeedPerMs = (region: DriftingRegion): number => isDrifting(region) ? region.drift.cells_per_hour / HOUR_MS : 0

/** Distance travelled at `at`: 0 before the start. */
const distanceAt = (region: DriftingRegion, starts_at: number, at: number): number => driftSpeedPerMs(region) * Math.max(0, at - starts_at)

/** Centre after `distance` cells of travel: `S + u × d + n × s(d)`, the sway left out when `sway` is false. */
const centerAfter = (region: DriftingRegion, distance: number, sway = true): Coordinates => {
  if (!isDrifting(region) || distance <= 0) {
    return region.center
  }
  const u = direction(region.drift.heading)
  // Right-hand normal of the heading.
  const n = {
    x: u.y,
    y: -u.x,
  }
  const side = sway ? swayAmplitude(region) * Math.sin((2 * Math.PI * distance) / (DRIFT_SWAY_WAVELENGTH_RADII * region.radius)) : 0
  return {
    x: region.center.x + u.x * distance + n.x * side,
    y: region.center.y + u.y * distance + n.y * side,
  }
}

/** The centre at `at` (fractional, may leave the world). Static at `S` before the start and without drift. */
export const driftCenter = (region: DriftingRegion, starts_at: number, at: number, { sway = true }: { sway?: boolean } = {}): Coordinates =>
  centerAfter(region, distanceAt(region, starts_at, at), sway)

/**
 * The region as it stands at `at`, for `regionShapeContains` and `regionOutline`: its centre, its radius, its outline
 * seed (always the stored start centre and radius) and its lobe turn (radii travelled, §1.3).
 */
export const regionAt = (region: DriftingRegion, starts_at: number, at: number): ShapedRegion => {
  if (!isDrifting(region)) {
    return {
      center: region.center,
      radius: region.radius,
    }
  }
  const distance = distanceAt(region, starts_at, at)
  return {
    center: centerAfter(region, distance),
    radius: region.radius,
    seed: {
      center: region.center,
      radius: region.radius,
    },
    turn: distance / region.radius,
  }
}

/** The cell lies in the world and inside the region at `at`. */
const coversAt = (region: DriftingRegion, starts_at: number, at: number, cell: Coordinates): boolean =>
  cell.x >= 1 && cell.y >= 1 && cell.x <= WORLD_SIZE && cell.y <= WORLD_SIZE && regionShapeContains(regionAt(region, starts_at, at), cell)

/** `steps + 1` points of the centre's path from `from` (the start by default) to `ends_at`, for drawing. */
export const trackOf = (region: DriftingRegion, starts_at: number, ends_at: number, steps = 32, from = starts_at): Coordinates[] => {
  const begin = Math.max(from, starts_at)
  if (!isDrifting(region) || begin >= ends_at) {
    return [ driftCenter(region, starts_at, Math.min(begin, ends_at)) ]
  }
  const count = Math.max(1, steps)
  return Array.from({ length: count + 1 }, (_, index) => driftCenter(region, starts_at, begin + ((ends_at - begin) * index) / count))
}

/** Distance from a cell to the sway-free segment of the track. */
const distanceToTrack = (region: DriftingRegion, starts_at: number, ends_at: number, cell: Coordinates): number => {
  const a = region.center
  const b = driftCenter(region, starts_at, ends_at, { sway: false })
  const abx = b.x - a.x
  const aby = b.y - a.y
  const length = abx * abx + aby * aby
  const t = length === 0 ? 0 : Math.max(0, Math.min(1, ((cell.x - a.x) * abx + (cell.y - a.y) * aby) / length))
  return Math.hypot(cell.x - (a.x + abx * t), cell.y - (a.y + aby * t))
}

/** The farthest a cell of the cloud gets from its sway-free track. */
const reach = (region: DriftingRegion): number => region.radius * REGION_EXTENT_FACTOR + swayAmplitude(region) + 1

/** Sample instants: one per 0.25 cell of travel over the event (just the start for a static region). */
const sampleTimes = (region: DriftingRegion, starts_at: number, ends_at: number): number[] => {
  const travel = driftSpeedPerMs(region) * Math.max(0, ends_at - starts_at)
  const count = Math.max(1, Math.ceil(travel / COVER_SAMPLE_CELLS))
  return Array.from({ length: count + 1 }, (_, index) => starts_at + ((ends_at - starts_at) * index) / count)
}

/**
 * When the cell is covered during the event: `from` the first covered sample, `to` the first sample after the last
 * covered one (or `ends_at`). Exact to one sample (0.25 cell of travel, a few game minutes). `null` when never covered.
 */
export const coverWindow = (region: DriftingRegion, starts_at: number, ends_at: number, cell: Coordinates): CoverWindow | null => {
  if (!isDrifting(region)) {
    return coversAt(region, starts_at, starts_at, cell)
      ? {
        from: starts_at,
        to: ends_at,
      }
      : null
  }
  if (distanceToTrack(region, starts_at, ends_at, cell) > reach(region)) {
    return null
  }
  const times = sampleTimes(region, starts_at, ends_at)
  let first = -1
  let last = -1
  times.forEach((time, index) => {
    if (coversAt(region, starts_at, time, cell)) {
      if (first < 0) {
        first = index
      }
      last = index
    }
  })
  if (first < 0) {
    return null
  }
  return {
    from: times[first],
    to: last === times.length - 1 ? ends_at : times[last + 1],
  }
}

/**
 * The given cells covered at some point of the event. Without `sway` the centre follows the straight track (the
 * scheduler's sweep count, §2.1).
 */
export const sweptCells = <T extends Coordinates>(region: DriftingRegion, starts_at: number, ends_at: number, cells: readonly T[], { sway = true }: { sway?: boolean } = {}): T[] => {
  if (!isDrifting(region)) {
    return cells.filter(cell => coversAt(region, starts_at, starts_at, cell))
  }
  const near = cells.filter(cell => distanceToTrack(region, starts_at, ends_at, cell) <= reach(region))
  if (near.length === 0) {
    return []
  }
  const times = sampleTimes(region, starts_at, ends_at)
  const shapes = times.map(time => {
    const shape = regionAt(region, starts_at, time)
    return sway ? shape : {
      ...shape,
      center: driftCenter(region, starts_at, time, { sway: false }),
    }
  })
  return near.filter(cell => cell.x >= 1 && cell.y >= 1 && cell.x <= WORLD_SIZE && cell.y <= WORLD_SIZE
    && shapes.some(shape => regionShapeContains(shape, cell)))
}

const COMPASS = [
  'le nord',
  'le nord-est',
  'l\'est',
  'le sud-est',
  'le sud',
  'le sud-ouest',
  'l\'ouest',
  'le nord-ouest',
] as const

/** « vers le nord-est », « vers l'est »: the closest of the eight compass words (§6). */
export const towardCompass = (heading: number): string => `vers ${COMPASS[Math.round(normalizeHeading(heading) / 45) % 8]}`
