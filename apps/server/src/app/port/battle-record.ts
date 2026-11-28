import { BattleRecordCounts } from '#core/player/battle-record'

/**
 * Read access to the battle record (slice 054), the single source of battle statistics. Slice 052 reads its battle
 * achievements and tasks through it and waits for `backfillDone()` before its own backfill.
 */
export interface BattleRecordPort {
  /** Every counter of the player's record; zeros and no biggest battle when nothing is recorded. */
  get(query: { player_id: string }): Promise<BattleRecordCounts>
  /** The one-time backfill of battles finished before the migration is over. */
  backfillDone(): Promise<boolean>
}
