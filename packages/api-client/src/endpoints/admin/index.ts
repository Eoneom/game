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
import {
  AdminExpeditionResolveRequest,
  AdminExpeditionResolveResponse,
  AdminSiteDeleteResponse,
  AdminSiteSpawnRequest,
  AdminSiteSpawnResponse,
  AdminSitesResponse,
} from './sites'
import {
  AdminRelicActionResponse,
  AdminRelicAssignRequest,
  AdminRelicsResponse,
} from './relics'
import {
  AdminGuildActionResponse,
  AdminGuildsResponse,
} from './guilds'
import {
  AdminHordePreviewResponse,
  AdminWorldEventCreateRequest,
  AdminWorldEventResponse,
  AdminWorldEventSchedulerResponse,
  AdminWorldEventsResponse,
} from './world-events'
import { AdminWorldResponse } from './world'
import { AdminTerritoryRebuildResponse } from './territory'
import {
  AdminBugReportCloseRequest,
  AdminBugReportResponse,
  AdminBugReportsResponse,
  AdminBugReportStatusFilter,
} from './bug-reports'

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

  /** Sites of interest (slice 049). */
  getSites(token: string): Promise<AdminSitesResponse> {
    return this.fetcher.get('/admin/sites', { token })
  }

  spawnSite(token: string, body: AdminSiteSpawnRequest): Promise<AdminSiteSpawnResponse> {
    return this.fetcher.post('/admin/sites/spawn', {
      token,
      body,
    })
  }

  deleteSite(token: string, site_id: string): Promise<AdminSiteDeleteResponse> {
    return this.fetcher.delete(`/admin/sites/${encodeURIComponent(site_id)}`, { token })
  }

  resolveExpeditionEvent(token: string, site_event_id: string, body: AdminExpeditionResolveRequest): Promise<AdminExpeditionResolveResponse> {
    return this.fetcher.post(`/admin/expedition/event/${encodeURIComponent(site_event_id)}/resolve`, {
      token,
      body,
    })
  }

  /** Guild members, cooldowns and board jobs (slice 056). */
  getGuilds(token: string): Promise<AdminGuildsResponse> {
    return this.fetcher.get('/admin/guilds', { token })
  }

  guildPlayerAction(token: string, player_id: string, action: 'reset-cooldown' | 'clear-strikes'): Promise<AdminGuildActionResponse> {
    return this.fetcher.post(`/admin/guilds/player/${encodeURIComponent(player_id)}/${action}`, { token })
  }

  guildJobAction(token: string, job_id: string, action: 'fail' | 'refund'): Promise<AdminGuildActionResponse> {
    return this.fetcher.post(`/admin/guilds/job/${encodeURIComponent(job_id)}/${action}`, { token })
  }

  /** Relic copies (slice 050). */
  getRelics(token: string): Promise<AdminRelicsResponse> {
    return this.fetcher.get('/admin/relics', { token })
  }

  relicAction(token: string, copy_id: string, action: 'release' | 'reset' | 'awaken'): Promise<AdminRelicActionResponse> {
    return this.fetcher.post(`/admin/relics/${encodeURIComponent(copy_id)}/${action}`, { token })
  }

  assignRelic(token: string, copy_id: string, body: AdminRelicAssignRequest): Promise<AdminRelicActionResponse> {
    return this.fetcher.post(`/admin/relics/${encodeURIComponent(copy_id)}/assign`, {
      token,
      body,
    })
  }

  getWorldEvents(token: string): Promise<AdminWorldEventsResponse> {
    return this.fetcher.get('/admin/world-event', { token })
  }

  createWorldEvent(token: string, body: AdminWorldEventCreateRequest): Promise<AdminWorldEventResponse> {
    return this.fetcher.post('/admin/world-event', { token, body })
  }

  startWorldEventNow(token: string, { world_event_id }: { world_event_id: string }): Promise<AdminWorldEventResponse> {
    return this.fetcher.post(`/admin/world-event/${encodeURIComponent(world_event_id)}/start-now`, { token })
  }

  endWorldEventNow(token: string, { world_event_id }: { world_event_id: string }): Promise<AdminWorldEventResponse> {
    return this.fetcher.post(`/admin/world-event/${encodeURIComponent(world_event_id)}/end-now`, { token })
  }

  cancelWorldEvent(token: string, { world_event_id }: { world_event_id: string }): Promise<AdminWorldEventResponse> {
    return this.fetcher.post(`/admin/world-event/${encodeURIComponent(world_event_id)}/cancel`, { token })
  }

  setWorldEventScheduler(token: string, body: { enabled: boolean }): Promise<AdminWorldEventSchedulerResponse> {
    return this.fetcher.put('/admin/world-event/scheduler', { token, body })
  }

  getHordePreview(token: string, { difficulty }: { difficulty?: number } = {}): Promise<AdminHordePreviewResponse> {
    return this.fetcher.get(`/admin/world-event/horde-preview${difficulty !== undefined ? `?difficulty=${difficulty}` : ''}`, { token })
  }

  /** Seed, generator version and proportions of the world (slice 055). */
  getWorld(token: string): Promise<AdminWorldResponse> {
    return this.fetcher.get('/admin/world', { token })
  }

  /** Rebuilds the whole territory table from the settlements (slice 065). Idempotent. */
  rebuildTerritory(token: string): Promise<AdminTerritoryRebuildResponse> {
    return this.fetcher.post('/admin/territory/rebuild', { token })
  }

  /** Bug reports from players (slice 063). */
  getBugReports(token: string, { status = 'open', page = 1 }: { status?: AdminBugReportStatusFilter, page?: number } = {}): Promise<AdminBugReportsResponse> {
    return this.fetcher.get('/admin/bug-reports', {
      token,
      searchParams: { status, page },
    })
  }

  getBugReport(token: string, report_id: string): Promise<AdminBugReportResponse> {
    return this.fetcher.get(`/admin/bug-reports/${encodeURIComponent(report_id)}`, { token })
  }

  closeBugReport(token: string, report_id: string, body: AdminBugReportCloseRequest): Promise<AdminBugReportResponse> {
    return this.fetcher.post(`/admin/bug-reports/${encodeURIComponent(report_id)}/close`, {
      token,
      body,
    })
  }

  reopenBugReport(token: string, report_id: string): Promise<AdminBugReportResponse> {
    return this.fetcher.post(`/admin/bug-reports/${encodeURIComponent(report_id)}/reopen`, { token })
  }
}
