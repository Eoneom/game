import {
  BattleRecordCounts,
  BattleRecordDelta
} from '#core/player/battle-record'

/** Battle counters per player (slice 054, `player_battle_record`). Counters never decrease. */
export type PlayerBattleRecordRepository = {
  /**
   * One upsert per delta: counters are added; `biggest_battle_*` is replaced only when the delta's value is strictly
   * larger than the stored one.
   */
  applyDeltas(deltas: BattleRecordDelta[]): Promise<void>
  findByPlayerId(query: { player_id: string }): Promise<BattleRecordCounts | null>
}
