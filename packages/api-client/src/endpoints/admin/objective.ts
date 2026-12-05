import type {
  AchievementCode,
  AchievementTier
} from '@server-core/objective/constant/achievement'
import type {
  AdminObjectivePlayerData,
  AdminObjectiveStatsData,
} from '@server-core/objective/admin-view'
import { GenericResponse } from '../../response'

/** The objective admin read models live in the server core (slice 073). */
export type {
  AdminObjectivePlayerData,
  AdminObjectiveRow,
  AdminObjectiveStatsData,
} from '@server-core/objective/admin-view'

export type AdminObjectivePlayerResponse = GenericResponse<AdminObjectivePlayerData>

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
