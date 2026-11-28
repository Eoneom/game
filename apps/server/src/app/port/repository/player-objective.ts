import {
  ObjectiveKind,
  ObjectiveStatus,
  PlayerObjective
} from '#core/objective/type'

export type NewPlayerObjective = Omit<PlayerObjective, 'id'>

/** Players whose current Guide step is `code` (admin funnel). */
export type GuideFunnelEntry = { code: string, players: number }

/** Tasks assigned since a date, per code (admin completion rate). */
export type TaskCompletionEntry = { code: string, assigned: number, completed: number }

/** Objectives of players (slice 052, `player_objective`). */
export type PlayerObjectiveRepository = {
  /** Inserts the row unless `(player_id, kind, code, period_key)` exists; returns the new id or `null`. */
  create(objective: NewPlayerObjective): Promise<string | null>
  getById(id: string): Promise<PlayerObjective | null>
  /** Oldest first; every filter is optional. */
  listByPlayer(args: {
    player_id: string
    kinds?: ObjectiveKind[]
    statuses?: ObjectiveStatus[]
    period_keys?: string[]
  }): Promise<PlayerObjective[]>
  /** Conditional transition `WHERE status IN from`: `false` when another call got there first. */
  transition(args: {
    id: string
    from: ObjectiveStatus[]
    to: ObjectiveStatus
    at: number
    reward?: PlayerObjective['reward']
    backfilled?: boolean
  }): Promise<boolean>
  /** Expires the `active` / `completed` tasks of `kind` outside `period_key`. */
  expireTasks(args: { player_id: string, kind: 'daily' | 'weekly', period_key: string }): Promise<void>
  /** Expires the `active` / `completed` rows whose `expires_at` has passed (world event rewards). */
  expireOverdue(args: { player_id: string, at: number }): Promise<void>
  delete(id: string): Promise<void>
  /** Deletes the player's tasks of a period (admin task reset). */
  deleteTasks(args: { player_id: string, period_keys: string[] }): Promise<void>
  guideFunnel(): Promise<GuideFunnelEntry[]>
  taskCompletionSince(args: { since: number }): Promise<TaskCompletionEntry[]>
}
