import type { Coordinates } from '#core/world/value/coordinates'

/** A run of consecutive path cells inside the viewer's vision, with the times the movement enters and leaves it. */
export interface VisibleStretch {
  points: [number, number][]
  enter_at: number
  exit_at: number
}

/**
 * The visible stretches of a foreign movement (slice 064 §7). Each path cell is timed by the cumulative step cost
 * between `started_at` and `arrive_at` (`cumulative[k]` = cost spent when entering cell `k`, `cumulative[0]` = 0); a
 * stretch is a maximal run of cells in vision. Only stretches still ahead (`exit_at ≥ now`) and starting within
 * the lookahead are returned. Nothing outside a stretch (origin, destination) is ever part of the answer.
 */
export const visibleStretches = ({
  cells,
  cumulative,
  started_at,
  arrive_at,
  inView,
  now,
  lookahead_ms,
}: {
  cells: Coordinates[]
  cumulative: number[]
  started_at: number
  arrive_at: number
  inView: (cell: Coordinates) => boolean
  now: number
  lookahead_ms: number
}): VisibleStretch[] => {
  if (cells.length === 0) {
    return []
  }
  const total = cumulative[cumulative.length - 1] ?? 0
  const duration = Math.max(0, arrive_at - started_at)
  const timeAt = (index: number): number => {
    if (index >= cells.length) {
      return arrive_at
    }
    return total > 0 ? started_at + duration * ((cumulative[index] ?? total) / total) : started_at
  }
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
  for (let index = 0; index < cells.length; index++) {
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
