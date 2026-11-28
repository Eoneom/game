/**
 * Calls from earlier slices into world events (slice 053). Bound to a no-op until 053 ships; slice 048 needs
 * `onWreckageEmptied` for visible event wreckage.
 */
export interface WorldEventPort {
  /** A `cell_wreckage` row owned by a world event was emptied and deleted, in the caller's transaction. */
  onWreckageEmptied(params: { world_event_id: string, at: number }): Promise<void>
}
