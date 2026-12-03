import type { Coordinates } from '#core/world/value/coordinates'

/** A path cell with the time the movement enters it. */
interface TimedCell {
  index: number
  cell: Coordinates
  entry_at: number
}

/** Where a movement stands at a time: the last cell it entered. */
interface TimelinePosition {
  index: number
  cell: Coordinates
  /** When it entered that cell, or the leg anchor time for the anchor cell. */
  entered_at: number
  /** When it enters the next cell; `null` on the destination. */
  next_entry_at: number | null
}

/**
 * Slice 068 §2: the one time helper of a movement. The current leg is timed from its anchor: `leg_started_at` (the
 * departure, the end of a regrouping, the end of a field battle delay) at the cumulative path cost `leg_start_cost`
 * (0 for a new path, `C_k` after a battle on cell `k`), up to `arrive_at` at the last cost. Before the anchor time the
 * troops wait on the anchor cell. Only the present and the future are answered: times before the latest anchor are
 * not kept.
 */
export class MovementTimeline {
  readonly cells: readonly Coordinates[]
  readonly cumulative: readonly number[]
  readonly leg_started_at: number
  readonly leg_start_cost: number
  readonly arrive_at: number
  /** Index of the anchor cell: the largest `i` with `C_i ≤ leg_start_cost`. */
  readonly anchor_index: number

  constructor({
    cells,
    cumulative,
    leg_started_at,
    leg_start_cost = 0,
    arrive_at,
  }: {
    cells: readonly Coordinates[]
    /** `C_0 = 0 … C_n`, one per cell (065's `RoutePort.cumulativeCosts`). */
    cumulative: readonly number[]
    leg_started_at: number
    leg_start_cost?: number
    arrive_at: number
  }) {
    this.cells = cells
    this.cumulative = cumulative
    this.leg_started_at = leg_started_at
    this.leg_start_cost = leg_start_cost
    this.arrive_at = Math.max(arrive_at, leg_started_at)
    let anchor = 0
    for (let index = 0; index < cumulative.length; index++) {
      if (cumulative[index] <= leg_start_cost + 1e-9) {
        anchor = index
      }
    }
    this.anchor_index = anchor
  }

  /** The movement's timeline from its stored leg fields (`leg_started_at` null → `started_at`). */
  static of({
    cells,
    cumulative,
    movement,
  }: {
    cells: readonly Coordinates[]
    cumulative: readonly number[]
    movement: { started_at: number, arrive_at: number | null, leg_started_at?: number | null, leg_start_cost?: number }
  }): MovementTimeline {
    return new MovementTimeline({
      cells,
      cumulative,
      leg_started_at: movement.leg_started_at ?? movement.started_at,
      leg_start_cost: movement.leg_start_cost ?? 0,
      arrive_at: movement.arrive_at ?? movement.leg_started_at ?? movement.started_at,
    })
  }

  private get total(): number {
    return this.cumulative[this.cumulative.length - 1] ?? 0
  }

  /** Path cost reached at `t`, clamped to the leg. */
  costAt(t: number): number {
    if (t <= this.leg_started_at) {
      return this.leg_start_cost
    }
    const span = this.arrive_at - this.leg_started_at
    if (span <= 0 || t >= this.arrive_at) {
      return Math.max(this.total, this.leg_start_cost)
    }
    return this.leg_start_cost + (this.total - this.leg_start_cost) * (t - this.leg_started_at) / span
  }

  /** When the movement enters cell `index` (cells up to the anchor answer the anchor time). */
  entryAt(index: number): number {
    if (index <= this.anchor_index) {
      return this.leg_started_at
    }
    if (index >= this.cells.length - 1) {
      return this.arrive_at
    }
    const remaining_cost = this.total - this.leg_start_cost
    if (remaining_cost <= 0) {
      return this.arrive_at
    }
    const reached = (this.cumulative[index] ?? this.total) - this.leg_start_cost
    return Math.round(this.leg_started_at + (this.arrive_at - this.leg_started_at) * reached / remaining_cost)
  }

  /** The last cell entered at `t` (the anchor cell while waiting). */
  positionAt(t: number): TimelinePosition {
    let index = this.anchor_index
    for (let next = this.anchor_index + 1; next < this.cells.length; next++) {
      if (this.entryAt(next) <= t) {
        index = next
      } else {
        break
      }
    }
    return {
      index,
      cell: this.cells[index],
      entered_at: this.entryAt(index),
      next_entry_at: index + 1 < this.cells.length ? this.entryAt(index + 1) : null,
    }
  }

  /** The cells after the current one at `t`, with their entry times. */
  remaining(t: number): TimedCell[] {
    const current = this.positionAt(t).index
    const cells: TimedCell[] = []
    for (let index = current + 1; index < this.cells.length; index++) {
      cells.push({
        index,
        cell: this.cells[index],
        entry_at: this.entryAt(index),
      })
    }
    return cells
  }

  /** The index of `cell` on the remaining path at `t`, the first occurrence; `null` when it is not ahead. */
  indexAhead(cell: Coordinates, t: number): number | null {
    const found = this.remaining(t).find(entry => entry.cell.x === cell.x && entry.cell.y === cell.y)
    return found ? found.index : null
  }

  /**
   * The leg after a field battle on cell `index` ended at `ended_at` (§2.2): the movement waits `delay_ms`, then the
   * remaining duration is kept.
   */
  delayedAt({
    index,
    ended_at,
    delay_ms,
  }: {
    index: number
    ended_at: number
    delay_ms: number
  }): { leg_started_at: number, leg_start_cost: number, arrive_at: number } {
    const remaining_ms = Math.max(0, this.arrive_at - this.entryAt(index))
    const leg_started_at = ended_at + delay_ms
    return {
      leg_started_at,
      leg_start_cost: this.cumulative[index] ?? this.leg_start_cost,
      arrive_at: leg_started_at + remaining_ms,
    }
  }
}
