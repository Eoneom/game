import type { MovementTimeline } from '#core/troop/movement/timeline'
import {
  BASE_STEP,
  DIAGONAL_FACTOR,
  MIN_STEP_COST,
} from '#core/world/constant/terrain'
import type { Coordinates } from '#core/world/value/coordinates'

/** The cell an interception waits on (slice 068 §6.2). */
export interface MeetingCell {
  cell: Coordinates
  /** Index of the cell on the target's stored path. */
  index: number
  /** When the target enters it. */
  meet_at: number
  /** When the interceptor gets there (strictly before `meet_at`). */
  arrive_at: number
  /** Path cost from the interceptor's origin. */
  distance: number
}

const octile = (left: Coordinates, right: Coordinates): number => {
  const dx = Math.abs(left.x - right.x)
  const dy = Math.abs(left.y - right.y)
  return Math.max(dx, dy) + (DIAGONAL_FACTOR - 1) * Math.min(dx, dy)
}

/** The cheapest path cost from `origin` to `cell` could be (every step on a road): never overestimates. */
export const lowerBoundCost = (origin: Coordinates, cell: Coordinates): number => octile(origin, cell) * BASE_STEP * MIN_STEP_COST

/**
 * `findMeetingCell` (slice 068 §6.2): the earliest cell of the target's remaining path, origin and destination
 * excluded, that the interceptor reaches strictly before the target enters it, within `max_distance` of path cost and
 * `max_wait_ms` of the target's entry. Cells that are not free for a post are skipped. One bounded Dijkstra (`reach`)
 * answers every candidate; the octile pre-filter only drops cells that cannot be reached in time.
 */
export async function findMeetingCell({
  target,
  now,
  origin,
  ms_per_cost,
  reach,
  isFree,
  max_distance,
  max_candidates,
  max_wait_ms,
}: {
  target: MovementTimeline
  now: number
  origin: Coordinates
  /** Travel time per unit of path cost toward `cell` (slowest unit, speed modifiers, storm and mist with that destination). */
  ms_per_cost: (cell: Coordinates) => number
  /** Path distance of every cell within `max_distance` of the origin, keyed `x,y` (`PathFinder.reach`). */
  reach: (max_distance: number) => Map<string, number> | Promise<Map<string, number>>
  /** A post may stand there for the interceptor (no settlement, no stationary troops of another player). */
  isFree: (cell: Coordinates) => boolean
  max_distance: number
  max_candidates: number
  max_wait_ms: number
}): Promise<MeetingCell | null> {
  const last = target.cells.length - 1
  const candidates = target.remaining(now)
    .filter(entry => entry.index > 0 && entry.index < last && entry.entry_at - now <= max_wait_ms)
    .slice(0, max_candidates)
    .filter((entry) => {
      const lower = lowerBoundCost(origin, entry.cell)
      if (lower > max_distance) {
        return false
      }
      if (now + lower * ms_per_cost(entry.cell) >= entry.entry_at) {
        return false
      }
      return isFree(entry.cell)
    })
  if (candidates.length === 0) {
    return null
  }
  const coverable = Math.max(...candidates.map((entry) => {
    const per_cost = ms_per_cost(entry.cell)
    return per_cost > 0 ? (entry.entry_at - now) / per_cost : max_distance
  }))
  const distances = await reach(Math.min(max_distance, coverable))
  for (const entry of candidates) {
    const distance = distances.get(`${entry.cell.x},${entry.cell.y}`)
    if (distance === undefined) {
      continue
    }
    const arrive_at = now + Math.round(distance * ms_per_cost(entry.cell))
    if (arrive_at < entry.entry_at) {
      return {
        cell: entry.cell,
        index: entry.index,
        meet_at: entry.entry_at,
        arrive_at,
        distance,
      }
    }
  }
  return null
}
