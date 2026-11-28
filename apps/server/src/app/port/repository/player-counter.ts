/** Sources the deployment backfill rebuilds non-battle counters from (slice 052). Lower bounds when data was purged. */
export type ObjectiveBackfillSources = {
  /** Σ finished building levels over the cities owned. */
  building_levels: number
  cities_owned: number
  technology_levels: number
  /** Units owned, every role, stationed, moving or reinforcing. */
  troops_owned: number
  defenses_owned: number
  outposts_owned: number
  /** Fills where the player owned the buy or the sell order. */
  trades_filled: number
  /** Water received as the seller of fills. */
  water_earned: number
  transport_reports: number
  /** Successful spy missions (owner spy reports with intel). */
  spy_reports: number
  exploration_reports: number
  /** `reinforcement` reports of hosts where the player owned the troops. */
  reinforcement_reports: number
}

/** Per-player counters (slice 052, `player_counter`). Values never decrease. */
export type PlayerCounterRepository = {
  /** Adds `delta` (> 0) to the counter, creating it at `delta`. */
  add(args: { player_id: string, code: string, delta: number }): Promise<void>
  /** Raises each counter to at least the given value (backfill, `meta:backfill_version`). */
  raiseTo(args: { player_id: string, values: Record<string, number> }): Promise<void>
  /** Every counter of the player, `meta:*` rows included. */
  listByPlayer(args: { player_id: string }): Promise<Record<string, number>>
  /** Locks the player's `meta:evaluation` row (created on first use) for the current transaction. */
  lockEvaluation(args: { player_id: string }): Promise<void>
  readBackfillSources(args: { player_id: string }): Promise<ObjectiveBackfillSources>
  /** Human players whose `meta:backfill_version` is below `version` (or missing), by id, after `after_id`. */
  listPlayersToBackfill(args: { version: number, after_id: string | null, limit: number }): Promise<string[]>
  /** Every human player id, by id, after `after_id` (admin recompute). */
  listHumanPlayerIds(args: { after_id: string | null, limit: number }): Promise<string[]>
}
