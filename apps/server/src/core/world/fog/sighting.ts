import { MovementTimeline } from '#core/troop/movement/timeline'
import type { Coordinates } from '#core/world/value/coordinates'

/** A run of consecutive path cells inside the viewer's vision, with the times the movement enters and leaves it. */
export interface VisibleStretch {
  points: [number, number][]
  enter_at: number
  exit_at: number
}

/**
 * The visible stretches of a foreign movement (slice 064 §7). Each path cell is timed by `MovementTimeline` (slice 068
 * §2: the cumulative step cost between the leg anchor and `arrive_at`, `cumulative[0]` = 0); a stretch is a maximal run
 * of cells in vision, from the anchor cell on (cells behind it were left on an earlier leg). Only stretches still ahead (`exit_at ≥ now`) and starting within
 * the lookahead are returned. Nothing outside a stretch (origin, destination) is ever part of the answer.
 */
export const visibleStretches = ({
  cells,
  cumulative,
  started_at,
  arrive_at,
  leg_started_at = null,
  leg_start_cost = 0,
  inView,
  now,
  lookahead_ms,
}: {
  cells: Coordinates[]
  cumulative: number[]
  started_at: number
  arrive_at: number
  /** The leg anchor (slice 068); `null` → `started_at`. */
  leg_started_at?: number | null
  leg_start_cost?: number
  inView: (cell: Coordinates) => boolean
  now: number
  lookahead_ms: number
}): VisibleStretch[] => {
  if (cells.length === 0) {
    return []
  }
  const timeline = MovementTimeline.of({
    cells,
    cumulative,
    movement: {
      started_at,
      arrive_at,
      leg_started_at,
      leg_start_cost,
    },
  })
  const timeAt = (index: number): number => index >= cells.length ? arrive_at : timeline.entryAt(index)
  const stretches: VisibleStretch[] = []
  let start = -1
  const flush = (end: number) => {
    // A movement stays on its destination cell until it arrives: the last cell's stretch ends at `arrive_at`.
    const enter_at = timeAt(start)
    const exit_at = end >= cells.length - 1 ? arrive_at : timeAt(end + 1)
    if (exit_at >= now && enter_at <= now + lookahead_ms) {
      stretches.push({
        points: cells.slice(start, end + 1).map(cell => [
          cell.x,
          cell.y,
        ]),
        enter_at: Math.round(enter_at),
        exit_at: Math.round(exit_at),
      })
    }
    start = -1
  }
  for (let index = timeline.anchor_index; index < cells.length; index++) {
    if (inView(cells[index])) {
      if (start < 0) {
        start = index
      }
    } else if (start >= 0) {
      flush(index - 1)
    }
  }
  if (start >= 0) {
    flush(cells.length - 1)
  }
  return stretches
}
