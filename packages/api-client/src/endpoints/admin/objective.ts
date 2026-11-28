import type {
  AchievementCode,
  AchievementTier
} from '@server-core/objective/constant/achievement'
import type {
  ObjectiveKind,
  ObjectiveStatus
} from '@server-core/objective/type'
import { GenericResponse } from '../../response'
import { Resource } from '../shared/resource'

/** One `player_objective` row as the operator sees it (slice 052). */
export interface AdminObjectiveRow {
  id: string
  kind: ObjectiveKind
  code: string
  period_key: string | null
  status: ObjectiveStatus
  baseline: number
  target: number
  reward: Partial<Resource>
  backfilled: boolean
  assigned_at: number
  completed_at: number | null
  claimed_at: number | null
  expires_at: number | null
}

/** `GET /admin/objective/player?name=`: counters, objective rows and achievements of one player. */
export interface AdminObjectivePlayerData {
  player: { id: string, name: string }
  counters: Record<string, number>
  objectives: AdminObjectiveRow[]
  achievements: { code: AchievementCode, tier: AchievementTier, earned_at: number, backfilled: boolean }[]
}

export type AdminObjectivePlayerResponse = GenericResponse<AdminObjectivePlayerData>

/** `GET /admin/objective/stats`: server-wide read-only aggregates. */
export interface AdminObjectiveStatsData {
  /** Players whose current Guide step is `code` (« bloqués à l'étape n »). */
  guide_funnel: { code: string, index: number, players: number }[]
  /** Tasks assigned over the last 7 days. */
  task_completion: { code: string, assigned: number, completed: number }[]
  achievement_holders: { code: AchievementCode, tier: AchievementTier, players: number }[]
}

export type AdminObjectiveStatsResponse = GenericResponse<AdminObjectiveStatsData>

export interface AdminObjectiveRecomputeRequest {
  /** One player; every human player (background job) when absent. */
  player_name?: string
  /** Re-runs the backfill counters before the evaluation. */
  rebuild_counters?: boolean
}

export type AdminObjectiveRecomputeResponse = GenericResponse<{ scheduled: boolean, player_count: number }>

export interface AdminObjectiveGrantAchievementRequest {
  player_name: string
  code: AchievementCode
  tier: AchievementTier
}

export type AdminObjectiveGrantAchievementResponse = GenericResponse<{ granted: boolean }>

export interface AdminObjectiveResetTasksRequest {
  player_name: string
}

export type AdminObjectiveResetTasksResponse = GenericResponse<{ reset: boolean }>
