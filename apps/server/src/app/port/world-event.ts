import type { RelicCode } from '#core/journal/constant/arc'

/**
 * Calls from earlier slices into world events (slice 053). Bound to a logged no-op until 053 ships; slice 048 needs
 * `onWreckageEmptied` for visible event wreckage, slice 050 `triggerStory` (relic story events) and `finish`
 * (« Résurgence » won).
 */
export interface WorldEventPort {
  /** A `cell_wreckage` row owned by a world event was emptied and deleted, in the caller's transaction. */
  onWreckageEmptied(params: { world_event_id: string, at: number }): Promise<void>
  /**
   * A relic power's `trigger_world_event` (slice 050 « Relic-triggered story events »), in the transaction that fires
   * the power. Story events fire once per world: `fired: false` when it already happened (or before 053).
   */
  triggerStory(params: { code: string, relic_code: RelicCode, power_id: string, at: number }): Promise<{ fired: boolean }>
  /** A « Résurgence » world event was won by a dig, in the dig transaction. */
  finish(params: { world_event_id: string, at: number }): Promise<void>
}
