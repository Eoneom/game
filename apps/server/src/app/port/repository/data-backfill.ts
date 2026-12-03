/** Key of the battle record backfill row (slice 054). */
export const BATTLE_RECORD_BACKFILL_KEY = 'battle_record'

/** Key of the boot step that turns existing human field stacks into halt posts (slice 068 §14). */
export const FIELD_POSTS_BACKFILL_KEY = 'field_posts'

/** Key of the boot step that writes every settlement's militia full (slice 070 §13). */
export const MILITIA_BACKFILL_KEY = 'militia'

/** Progress of a resumable data backfill (slice 054, `data_backfill`). */
export type DataBackfillState = {
  key: string
  /** Only data older than this is backfilled; newer data goes through the live path. */
  cutoff_at: number
  /** Last processed item, `null` before the first page. */
  cursor: string | null
  done_at: number | null
}

export type DataBackfillRepository = {
  get(query: { key: string }): Promise<DataBackfillState | null>
  /** Locks the row (`SELECT … FOR UPDATE`) in the current transaction. */
  getForUpdate(query: { key: string }): Promise<DataBackfillState | null>
  saveCursor(params: { key: string, cursor: string }): Promise<void>
  finish(params: { key: string, done_at: number }): Promise<void>
  /** A one-shot boot step ran (slice 068 `field_posts`): the row is written done, created when missing. */
  markDone(params: { key: string, at: number }): Promise<void>
}
