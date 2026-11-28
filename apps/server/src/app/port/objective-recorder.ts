import {
  BattleCounterCode,
  StoredCounterCode
} from '#core/objective/counter'

/**
 * Records game facts for Objectives and Achievements (slice 052), inside the transaction of the domain command that
 * produces them. After the commit, one `objective:progressed` per player carries the grouped deltas to the
 * evaluation; a rollback drops both the counts and the event.
 */
export interface ObjectiveRecorder {
  /** Inside the current transaction. Ignores system players and non-positive deltas. Writes `player_counter`. */
  count(args: { player_id: string, counter: StoredCounterCode, delta?: number }): Promise<void>
  /**
   * Inside the current transaction, for counts stored elsewhere (the battle record of slice 054): no write, only the
   * after-commit event. An empty `deltas` still asks for an evaluation (e.g. a story quest just started).
   */
  notify(args: { player_id: string, deltas: { counter: BattleCounterCode, delta: number }[] }): Promise<void>
}
