import { BattleEntity } from '#core/combat/entity/battle'

export interface BattleRepository {
  create(battle: BattleEntity): Promise<string>
  update(battle: BattleEntity): Promise<void>
  getById(id: string): Promise<BattleEntity>
  getByMovementId(movement_id: string): Promise<BattleEntity | null>
  /** Slice 068: a field encounter between this movement and this post already happened (one battle per pair). */
  hasEncounter(query: { movement_id: string, post_id: string }): Promise<boolean>
  /** Battles that targeted this city or outpost since `since` (ms), any status. */
  countByTargetSince(query: { target_id: string, since: number }): Promise<number>
  /** Battles still running on this city or outpost (outpost abandon, slice 058). */
  countInProgressByTarget(query: { target_id: string }): Promise<number>
  /**
   * Finished battles with `finished_at < before`, ordered by `(finished_at, id)`, strictly after the battle
   * `after_battle_id` in that order (from the start when `null`); without round summaries (slice 054 backfill).
   */
  listFinishedBefore(query: { before: number, after_battle_id: string | null, limit: number }): Promise<BattleEntity[]>
}
