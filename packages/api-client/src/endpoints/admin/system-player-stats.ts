import type { AdminSystemPlayerStatsSnapshot } from '@server-core/system-player/observability/view'
import { GenericResponse } from '../../response'

/** The AI observability read models live in the server core (slice 073). */
export type {
  AdminSystemPlayerBrain,
  AdminSystemPlayerBuildingLevel,
  AdminSystemPlayerCityBuildings,
  AdminSystemPlayerCitySummary,
  AdminSystemPlayerDecision,
  AdminSystemPlayerDefenseCount,
  AdminSystemPlayerGoal,
  AdminSystemPlayerOngoingMovement,
  AdminSystemPlayerOutpostSummary,
  AdminSystemPlayerPacing,
  AdminSystemPlayerPendingRecruitment,
  AdminSystemPlayerStatsSnapshot,
  AdminSystemPlayerTechnologyLevel,
  AdminSystemPlayerTroopCount,
} from '@server-core/system-player/observability/view'

export interface AdminSystemPlayerStatsDataResponse {
  players: AdminSystemPlayerStatsSnapshot[]
}

export type AdminSystemPlayerStatsResponse = GenericResponse<AdminSystemPlayerStatsDataResponse>
