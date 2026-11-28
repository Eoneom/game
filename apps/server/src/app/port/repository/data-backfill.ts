/** Key of the battle record backfill row (slice 054). */
export const BATTLE_RECORD_BACKFILL_KEY = 'battle_record'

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
}
