/** Interception (slice 068 §6, §13). Relative imports only: re-exported by the API client. */
import { BASE_STEP } from '../../world/constant/terrain'

/** Bound of the interceptor's search: 60 plain steps of path cost (up to 120 on roads). */
export const INTERCEPT_MAX_DISTANCE = 60 * BASE_STEP

/** Cells of the target's remaining path examined, in path order. */
export const INTERCEPT_MAX_CANDIDATES = 400

/** Bounded Dijkstra results kept per process (origin, bound bucket, path-finder generation). */
export const MEETING_REACH_CACHE_SIZE = 64

/** How long a cached Dijkstra result is reused. */
export const MEETING_REACH_CACHE_TTL_MS = 30_000

/** Why a missed interception failed (§6.5): « Cible perdue », « Trop tard », « Case occupée », « Cible jamais venue ». */
export type InterceptionOutcome = 'target_lost' | 'too_late' | 'cell_taken' | 'never_came'

/** `report_interception` (slice 068 §10): why the interception failed and where, for the interceptor's owner only. */
export interface ReportInterceptionMetadata {
  outcome: InterceptionOutcome
  target_owner_player_id: string | null
  x: number
  y: number
}
