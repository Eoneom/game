import { Fetcher } from '../../fetcher'
import { AdminSystemPlayerObservabilityResponse } from './system-player-observability'
import { AdminSystemPlayerStatsResponse } from './system-player-stats'
import { AdminForceSystemPlayerTickResponse } from './system-player-tick'
import {
  AdminCombatSimulatorRequest,
  AdminCombatSimulatorResponse,
} from './combat-simulator'
import {
  AdminObjectiveGrantAchievementRequest,
  AdminObjectiveGrantAchievementResponse,
  AdminObjectivePlayerResponse,
  AdminObjectiveRecomputeRequest,
  AdminObjectiveRecomputeResponse,
  AdminObjectiveResetTasksRequest,
  AdminObjectiveResetTasksResponse,
  AdminObjectiveStatsResponse,
} from './objective'

export class AdminEndpoint {
  private fetcher: Fetcher

  constructor({ fetcher }: { fetcher: Fetcher }) {
    this.fetcher = fetcher
  }

  getSystemPlayerObservability(token: string): Promise<AdminSystemPlayerObservabilityResponse> {
    return this.fetcher.get('/admin/system-player-observability', { token })
  }

  getSystemPlayerStats(token: string): Promise<AdminSystemPlayerStatsResponse> {
    return this.fetcher.get('/admin/system-player-stats', { token })
  }

  forceSystemPlayerTick(token: string): Promise<AdminForceSystemPlayerTickResponse> {
    return this.fetcher.post('/admin/system-player-tick', { token })
  }

  simulateCombat(
    token: string,
    body: AdminCombatSimulatorRequest,
  ): Promise<AdminCombatSimulatorResponse> {
    return this.fetcher.post('/admin/combat-simulator', { token, body })
  }

  getObjectivePlayer(token: string, { name }: { name: string }): Promise<AdminObjectivePlayerResponse> {
    return this.fetcher.get('/admin/objective/player', {
      token,
      searchParams: { name },
    })
  }

  getObjectiveStats(token: string): Promise<AdminObjectiveStatsResponse> {
    return this.fetcher.get('/admin/objective/stats', { token })
  }

  recomputeObjectives(token: string, body: AdminObjectiveRecomputeRequest): Promise<AdminObjectiveRecomputeResponse> {
    return this.fetcher.post('/admin/objective/recompute', { token, body })
  }

  grantAchievement(token: string, body: AdminObjectiveGrantAchievementRequest): Promise<AdminObjectiveGrantAchievementResponse> {
    return this.fetcher.post('/admin/objective/grant-achievement', { token, body })
  }

  resetObjectiveTasks(token: string, body: AdminObjectiveResetTasksRequest): Promise<AdminObjectiveResetTasksResponse> {
    return this.fetcher.post('/admin/objective/reset-tasks', { token, body })
  }
}
