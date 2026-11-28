/** The generated world (slice 055 §10): one row, written at the first boot. */
export interface WorldInfo {
  seed: number
  size: number
  generator_version: number
  /** ms */
  generated_at: number
  /** Bumped by each « Tracer une route » (slice 056); missing = 0. */
  road_revision?: number
}
