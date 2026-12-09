import { WORLD_SIZE } from '#core/world/constant/size'
import type { Coordinates } from '#core/world/value/coordinates'
import { seededUnit } from '#core/world-event/calendar'
import {
  DRIFT_HEADING_CANDIDATES,
  DRIFT_OVERLAP_STEP_MS,
  DRIFT_SPEED_JITTER,
  REGION_MAX_RADIUS,
  REGION_MIN_HUMAN_SETTLEMENTS,
  REGION_MIN_RADIUS,
} from '#core/world-event/constant/rules'
import {
  type DriftingRegion,
  driftCenter,
  driftSpeedPerMs,
  normalizeHeading,
  realDrift,
  type StoredDrift,
  sweptCells,
  swayAmplitude,
} from '#core/world-event/drift'
import type {
  WorldEventRecord,
  WorldEventRegion,
} from '#core/world-event/type'
import {
  REGION_EXTENT_FACTOR,
  regionShapeContains,
  type ShapedRegion,
} from '#core/world-event/region-shape'

export const chebyshev = (a: Coordinates, b: Coordinates): number => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y))

export const manhattan = (a: Coordinates, b: Coordinates): number => Math.abs(a.x - b.x) + Math.abs(a.y - b.y)

/** The region's organic outline (`region-shape.ts`, clipped to the world) contains the cell. */
export const regionContains = (region: ShapedRegion, cell: Coordinates): boolean => cell.x >= 1 && cell.y >= 1 && cell.x <= WORLD_SIZE && cell.y <= WORLD_SIZE && regionShapeContains(region, cell)

/**
 * Two regions may overlap unless their centres are farther apart than both outlines can reach (`REGION_EXTENT_FACTOR`):
 * a conservative test, so two regions never share a cell.
 */
export const regionsOverlap = (a: WorldEventRegion, b: WorldEventRegion): boolean =>
  Math.hypot(a.center.x - b.center.x, a.center.y - b.center.y) <= (a.radius + b.radius) * REGION_EXTENT_FACTOR

/**
 * The region of an event with its real-time drift (slice 071): `params.drift` over the game time scale. Rows without
 * a drift (announced or active before slice 071) or with speed 0 are static at their stored centre.
 */
export const driftingRegionOf = (event: Pick<WorldEventRecord, 'region' | 'params'>, scale: number): DriftingRegion | null => {
  if (!event.region) {
    return null
  }
  const drift = event.params.drift
  return {
    center: event.region.center,
    radius: event.region.radius,
    drift: drift && drift.speed > 0 ? realDrift(drift, scale) : null,
  }
}

/** A region over the time it is shown: from `announce_at`, at its start centre until `starts_at`, to `ends_at`. */
export type TrackedRegion = {
  region: DriftingRegion
  announce_at: number
  starts_at: number
  ends_at: number
}

/** The sway-free centres of a tracked region at its first and last shown instants, inflated by its reach. */
const trackBox = (tracked: TrackedRegion, from: number, to: number, margin: number) => {
  const a = driftCenter(tracked.region, tracked.starts_at, from, { sway: false })
  const b = driftCenter(tracked.region, tracked.starts_at, to, { sway: false })
  const pad = tracked.region.radius * REGION_EXTENT_FACTOR + swayAmplitude(tracked.region) + margin
  return {
    left: Math.min(a.x, b.x) - pad,
    right: Math.max(a.x, b.x) + pad,
    bottom: Math.min(a.y, b.y) - pad,
    top: Math.max(a.y, b.y) + pad,
  }
}

/**
 * Two regions overlap when, at an instant both are shown, their centres are closer than
 * `(r1 + r2) × REGION_EXTENT_FACTOR + A1 + A2` (slice 071 §2.3). Sway-free positions are sampled every `step_ms` over
 * the common window, plus the travel of one step as margin, so the test stays conservative. Two static regions
 * reduce to `regionsOverlap`.
 */
export const tracksOverlap = (a: TrackedRegion, b: TrackedRegion, step_ms = DRIFT_OVERLAP_STEP_MS): boolean => {
  const from = Math.max(a.announce_at, b.announce_at)
  const to = Math.min(a.ends_at, b.ends_at)
  if (from > to) {
    return false
  }
  const speed_a = driftSpeedPerMs(a.region)
  const speed_b = driftSpeedPerMs(b.region)
  if (speed_a === 0 && speed_b === 0) {
    return regionsOverlap(a.region, b.region)
  }
  const step = Math.max(1, step_ms)
  const margin = (speed_a + speed_b) * step
  const box_a = trackBox(a, from, to, margin)
  const box_b = trackBox(b, from, to, 0)
  if (box_a.right < box_b.left || box_b.right < box_a.left || box_a.top < box_b.bottom || box_b.top < box_a.bottom) {
    return false
  }
  const limit = (a.region.radius + b.region.radius) * REGION_EXTENT_FACTOR + swayAmplitude(a.region) + swayAmplitude(b.region) + margin
  const count = Math.max(1, Math.ceil((to - from) / step))
  for (let index = 0; index <= count; index += 1) {
    const at = Math.min(to, from + index * step)
    const center_a = driftCenter(a.region, a.starts_at, at, { sway: false })
    const center_b = driftCenter(b.region, b.starts_at, at, { sway: false })
    if (Math.hypot(center_a.x - center_b.x, center_a.y - center_b.y) <= limit) {
      return true
    }
  }
  return false
}

/**
 * A settlement in the aim of the planner, with its weight (slice 076: an Embellie counts a settlement it swept within
 * 7 game days for half); 1 when absent.
 */
export type AimedSettlement = Coordinates & { weight?: number }

const weightOf = (settlements: readonly AimedSettlement[]): number => settlements.reduce((sum, settlement) => sum + (settlement.weight ?? 1), 0)

const isInWorld = (point: Coordinates): boolean => point.x >= 1 && point.y >= 1 && point.x <= WORLD_SIZE && point.y <= WORLD_SIZE

const round = (value: number, digits: number): number => Math.round(value * 10 ** digits) / 10 ** digits

/**
 * The track of a drifting region (slice 071 §2.1), centred on `heart` at mid-event: a seeded speed (± 25 %), eight
 * candidate headings 45° apart from a seeded offset (or the imposed `heading`), kept when the centre stays inside the
 * world at both ends and the track overlaps no `taken` region, tried again at half and a quarter of the length; the
 * candidate sweeping the largest weight of `settlements` (sway ignored; slice 076) wins, ties to the first in seeded order. With `fit` false
 * (admin fallback) the bounds and the taken regions are ignored. `null` when nothing fits.
 */
export const planTrack = ({
  heart,
  radius,
  base_speed,
  speed,
  heading,
  window,
  hour_ms,
  scale,
  settlements,
  taken,
  seed,
  step_ms = DRIFT_OVERLAP_STEP_MS,
  fit = true,
}: {
  heart: Coordinates
  radius: number
  /** The code's speed in cells per game hour, before the seeded jitter. */
  base_speed: number
  /** An imposed speed (admin), without jitter. */
  speed?: number
  /** An imposed heading (admin), in degrees. */
  heading?: number
  window: { announce_at: number, starts_at: number, ends_at: number }
  /** Real length of one game hour (`scaleWorldEventMs(1 h)`). */
  hour_ms: number
  scale: number
  /** Human cities and outposts, weighted for an Embellie (slice 076). */
  settlements: AimedSettlement[]
  taken: TrackedRegion[]
  seed: string
  step_ms?: number
  fit?: boolean
}): { center: Coordinates, drift: StoredDrift } | null => {
  const full_speed = speed ?? base_speed * (1 + (2 * seededUnit(`drift:speed:${seed}`) - 1) * DRIFT_SPEED_JITTER)
  const hours = Math.max(0, window.ends_at - window.starts_at) / hour_ms
  const spacing = 360 / DRIFT_HEADING_CANDIDATES
  const offset = seededUnit(`drift:heading:${seed}`) * spacing
  const first = Math.floor(seededUnit(`drift:order:${seed}`) * DRIFT_HEADING_CANDIDATES)
  const headings = heading !== undefined
    ? [ normalizeHeading(heading) ]
    : Array.from({ length: DRIFT_HEADING_CANDIDATES }, (_, index) => normalizeHeading(offset + ((first + index) % DRIFT_HEADING_CANDIDATES) * spacing))
  for (const factor of fit ? [
    1,
    0.5,
    0.25,
  ] : [ 1 ]) {
    let best: { center: Coordinates, drift: StoredDrift, swept: number } | null = null
    for (const candidate of headings) {
      const drift = {
        heading: round(candidate, 1),
        speed: round(full_speed * factor, 3),
      }
      const length = drift.speed * hours
      const radians = (drift.heading * Math.PI) / 180
      const center = {
        x: Math.round(heart.x - (Math.sin(radians) * length) / 2),
        y: Math.round(heart.y - (Math.cos(radians) * length) / 2),
      }
      const region: DriftingRegion = {
        center,
        radius,
        drift: realDrift(drift, scale),
      }
      const end = driftCenter(region, window.starts_at, window.ends_at, { sway: false })
      if (fit && (!isInWorld(center) || !isInWorld(end))) {
        continue
      }
      const tracked = {
        region,
        ...window,
      }
      if (fit && taken.some(other => tracksOverlap(tracked, other, step_ms))) {
        continue
      }
      const swept = weightOf(sweptCells(region, window.starts_at, window.ends_at, settlements, { sway: false }))
      if (!best || swept > best.swept) {
        best = {
          center,
          drift,
          swept,
        }
      }
    }
    if (best) {
      return {
        center: best.center,
        drift: best.drift,
      }
    }
  }
  return null
}

/** Radius 13–20, seeded (5–8 before the larger map of slice 055). */
export const seededRadius = (seed: string): number => REGION_MIN_RADIUS + Math.floor(seededUnit(`radius:${seed}`) * (REGION_MAX_RADIUS - REGION_MIN_RADIUS + 1))

/**
 * Centre of a new region: a cell with at least 3 human settlements within the radius (a weight of 3 for an Embellie,
 * slice 076), not overlapping `taken`,
 * preferring the cells farther from `recent` centres (so events spread over time). On a world where no cell gathers
 * 3 settlements (a handful of players), the best cell covering at least one settlement is used instead. Seeded
 * tie-break; `null` when no cell covers a settlement. Regions skip water: the centre is never a water cell (slice 055).
 */
export const pickRegionCenter = ({
  radius,
  settlements,
  taken,
  recent,
  seed,
  isLand = () => true,
  overlaps = region => taken.some(other => regionsOverlap(region, other)),
}: {
  radius: number
  /** Human cities and outposts, weighted for an Embellie (slice 076). */
  settlements: AimedSettlement[]
  /** Regions announced or active over the same window. */
  taken: WorldEventRegion[]
  /** Centres of recent environmental events. */
  recent: Coordinates[]
  seed: string
  /** False on water cells (sea, lakes, drowned cities). */
  isLand?: (cell: Coordinates) => boolean
  /** The candidate overlaps a taken region; `regionsOverlap` against `taken` by default (drifting tracks: slice 071). */
  overlaps?: (region: WorldEventRegion) => boolean
}): Coordinates | null => {
  // A settlement is inside a region only within the outline's reach, so centres farther than that never cover one.
  const reach = Math.ceil(radius * REGION_EXTENT_FACTOR)
  const candidates = new Map<string, Coordinates>()
  for (const settlement of settlements) {
    for (let dy = -reach; dy <= reach; dy += 1) {
      for (let dx = -reach; dx <= reach; dx += 1) {
        const x = settlement.x + dx
        const y = settlement.y + dy
        if (x < 1 || y < 1 || x > WORLD_SIZE || y > WORLD_SIZE || !isLand({
          x,
          y,
        })) {
          continue
        }
        candidates.set(`${x}:${y}`, {
          x,
          y,
        })
      }
    }
  }
  let best: { center: Coordinates, score: number, enough: boolean } | null = null
  for (const center of candidates.values()) {
    const region = {
      center,
      radius,
    }
    const inside = weightOf(settlements.filter(settlement => regionShapeContains(region, settlement)))
    if (inside === 0 || overlaps(region)) {
      continue
    }
    const enough = inside >= REGION_MIN_HUMAN_SETTLEMENTS
    const spread = recent.length === 0 ? WORLD_SIZE : Math.min(...recent.map(other => chebyshev(center, other)))
    const score = Math.min(spread, 3 * radius) * 10 + inside + seededUnit(`${seed}:${center.x}:${center.y}`)
    if (!best || (enough && !best.enough) || (enough === best.enough && score > best.score)) {
      best = {
        center,
        score,
        enough,
      }
    }
  }
  return best?.center ?? null
}
