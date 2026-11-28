/** Slice 052 objective kinds; `reward` rows are world event rewards collected through the same claim (slice 053). */
export type ObjectiveKind = 'guide' | 'daily' | 'weekly' | 'story' | 'reward'

export type ObjectiveStatus = 'active' | 'completed' | 'claimed' | 'skipped' | 'expired'

export type TaskKind = 'daily' | 'weekly'

/** Resources credited on claim; absent resources are 0. */
export type ObjectiveReward = Partial<Record<'plastic' | 'mushroom' | 'plasma' | 'water', number>>

/** One `player_objective` row. Times in ms. */
export type PlayerObjective = {
  id: string
  player_id: string
  kind: ObjectiveKind
  code: string
  /** Tasks only: `d:2026-11-27` / `w:2026-W48`. */
  period_key: string | null
  /** Tasks: counter value at draw time. */
  baseline: number
  target: number
  status: ObjectiveStatus
  reward: ObjectiveReward
  world_event_id: string | null
  /** Daily task drawn by the period's reroll. */
  rerolled: boolean
  backfilled: boolean
  assigned_at: number
  completed_at: number | null
  claimed_at: number | null
  expires_at: number | null
}
