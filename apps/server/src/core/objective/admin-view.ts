/** What the objective admin reads send (slice 052). Relative imports only: re-exported by the API client (slice 073). */
import type { Resource } from '../../shared/resource'
import type {
  AchievementCode,
  AchievementTier,
} from './constant/achievement'
import type {
  ObjectiveKind,
  ObjectiveStatus,
} from './type'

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

/** `GET /admin/objective/stats`: server-wide read-only aggregates. */
export interface AdminObjectiveStatsData {
  /** Players whose current Guide step is `code` (« bloqués à l'étape n »). */
  guide_funnel: { code: string, index: number, players: number }[]
  /** Tasks assigned over the last 7 days. */
  task_completion: { code: string, assigned: number, completed: number }[]
  achievement_holders: { code: AchievementCode, tier: AchievementTier, players: number }[]
}
