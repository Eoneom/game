import {
  PgBoss,
  type WorkHandlerFor,
  type WorkOptions
} from 'pg-boss'
import { AppLogger } from '#app/port/logger'
import type {
  JobQueue as JobQueuePort,
  RelicJobData,
  TerraformJobData,
  PendingBuildingUpgrade,
  PendingCityResourcesGather,
  PendingOutpostResourcesGather,
  PendingReportCleanup,
  PendingChatCleanup,
  PendingRankingCompute,
  PendingExchangeOrderExpire,
  PendingSystemPlayerTick,
  PendingTechnologyResearch,
  PendingTroopMovementFinish,
  PendingTroopRecruitProgress,
  TroopRecruitProgressJobData,
  DefenseBuildProgressJobData,
  PendingDefenseBuildProgress
} from '#app/port/job-queue'
import {
  PGBOSS_SCHEMA,
  resolveDatabaseUrl,
  type JobQueueContext
} from '#adapter/job-queue/context'
import {
  BUILDING_UPGRADE_FINISH_QUEUE,
  cancelBuildingUpgradeFinish,
  getPendingBuildingUpgrade,
  scheduleBuildingUpgradeFinish
} from '#adapter/job-queue/building/finish-upgrade'
import {
  TECHNOLOGY_RESEARCH_FINISH_QUEUE,
  cancelTechnologyResearchFinish,
  getPendingTechnologyResearch,
  scheduleTechnologyResearchFinish
} from '#adapter/job-queue/technology/finish-research'
import {
  TROOP_RECRUIT_PROGRESS_QUEUE,
  cancelTroopRecruitProgress,
  getPendingTroopRecruitProgress,
  scheduleTroopRecruitProgress
} from '#adapter/job-queue/troop/recruit'
import {
  DEFENSE_BUILD_PROGRESS_QUEUE,
  cancelDefenseBuildProgress,
  getPendingDefenseBuildProgress,
  scheduleDefenseBuildProgress
} from '#adapter/job-queue/defense/build'
import {
  TROOP_MOVEMENT_FINISH_QUEUE,
  cancelTroopMovementFinish,
  getPendingTroopMovementFinish,
  scheduleTroopMovementFinish
} from '#adapter/job-queue/troop/finish-movement'
import {
  CITY_RESOURCES_GATHER_QUEUE,
  ensureCityResourcesGatherScheduled,
  getPendingCityResourcesGather,
  scheduleCityResourcesGather
} from '#adapter/job-queue/city/gather'
import {
  OUTPOST_RESOURCES_GATHER_QUEUE,
  ensureOutpostResourcesGatherScheduled,
  getPendingOutpostResourcesGather,
  scheduleOutpostResourcesGather
} from '#adapter/job-queue/outpost/gather'
import {
  REPORT_CLEANUP_QUEUE,
  ensureReportCleanupScheduled,
  getPendingReportCleanup,
  scheduleReportCleanup
} from '#adapter/job-queue/communication/cleanup-old-read-reports'
import {
  CHAT_CLEANUP_QUEUE,
  ensureChatCleanupScheduled,
  getPendingChatCleanup,
  scheduleChatCleanup
} from '#adapter/job-queue/communication/cleanup-chat'
import {
  RANKING_COMPUTE_QUEUE,
  ensureRankingComputeScheduled,
  getPendingRankingCompute,
  scheduleRankingCompute
} from '#adapter/job-queue/ranking/compute'
import {
  EXCHANGE_ORDER_EXPIRE_QUEUE,
  ensureExchangeOrderExpireScheduled,
  getPendingExchangeOrderExpire,
  scheduleExchangeOrderExpire
} from '#adapter/job-queue/exchange/expire'
import {
  SYSTEM_PLAYER_TICK_QUEUE,
  ensureSystemPlayerTickScheduled,
  getPendingSystemPlayerTick,
  scheduleSystemPlayerTick
} from '#adapter/job-queue/player/system-tick'
import {
  BATTLE_RECORD_BACKFILL_QUEUE,
  ensureBattleRecordBackfillScheduled
} from '#adapter/job-queue/player/battle-record-backfill'
import {
  OBJECTIVE_RECOMPUTE_QUEUE,
  scheduleObjectiveRecompute
} from '#adapter/job-queue/objective/recompute'
import {
  COMBAT_ROUND_ADVANCE_QUEUE,
  scheduleCombatRoundAdvance,
} from '#adapter/job-queue/combat/advance-round'
import {
  SITE_MAINTAIN_QUEUE,
  ensureSiteMaintainScheduled,
  scheduleSiteMaintain,
} from '#adapter/job-queue/exploration/site-maintain'
import {
  SITE_EVENT_EXPIRE_QUEUE,
  scheduleSiteEventExpire,
} from '#adapter/job-queue/exploration/event-expire'
import {
  FIELD_POST_EXPIRE_QUEUE,
  scheduleFieldPostExpire,
} from '#adapter/job-queue/troop/field-post-expire'
import {
  RELIC_JOB_QUEUES,
  scheduleRelicJob,
} from '#adapter/job-queue/relic/jobs'
import {
  TERRITORY_PASSAGE_QUEUE,
  scheduleTerritoryPassage,
} from '#adapter/job-queue/territory/passage'
import {
  FIELD_ENCOUNTER_QUEUE,
  scheduleFieldEncounter,
} from '#adapter/job-queue/troop/encounter'
import {
  TERRAFORM_JOB_QUEUES,
  scheduleTerraformJob,
} from '#adapter/job-queue/terraform/jobs'
import {
  WORLD_EVENT_HORDE_WAVE_QUEUE,
  WORLD_EVENT_TICK_QUEUE,
  WORLD_EVENT_TRANSITION_QUEUE,
  ensureWorldEventTickScheduled,
  scheduleHordeWave,
  scheduleWorldEventTick,
  scheduleWorldEventTransition,
} from '#adapter/job-queue/world-event/jobs'
import type { WorldEventStatus } from '#core/world-event/constant/code'
import {
  GUILD_BOOST_FADE_QUEUE,
  GUILD_TICK_QUEUE,
  ensureGuildBoostFadeScheduled,
  ensureGuildTickScheduled,
  scheduleGuildBoostFade,
  scheduleGuildTick,
} from '#adapter/job-queue/guild/jobs'
import {
  OCCUPATION_TICK_QUEUE,
  ensureOccupationTickScheduled,
  scheduleOccupationTick,
} from '#adapter/job-queue/occupation/jobs'
import {
  TROOP_UPKEEP_QUEUE,
  ensureTroopUpkeepScheduled,
  scheduleTroopUpkeep,
} from '#adapter/job-queue/troop/upkeep'
import {
  ROUTE_CHECK_QUEUE,
  ensureRouteCheckScheduled,
  getPendingRouteCheck,
  scheduleRouteCheck,
} from '#adapter/job-queue/route/check'
import {
  SESSION_PURGE_QUEUE,
  ensureSessionPurgeScheduled,
  scheduleSessionPurge,
} from '#adapter/job-queue/auth/purge-sessions'
import {
  JOB_MAINTENANCE_INTERVAL_SECONDS,
  applyShortJobRetention,
} from '#adapter/job-queue/retention'

export class JobQueue implements JobQueuePort {
  private readonly ctx: JobQueueContext
  private started = false

  constructor({
    logger,
    connectionString
  }: {
    logger: AppLogger
    connectionString?: string
  }) {
    const boss = new PgBoss({
      connectionString: resolveDatabaseUrl(connectionString),
      schema: PGBOSS_SCHEMA,
      // Slice 072 §1: run the deletion of finished jobs every few minutes rather than once a day.
      maintenanceIntervalSeconds: JOB_MAINTENANCE_INTERVAL_SECONDS
    })

    this.ctx = {
      boss,
      logger
    }

    this.ctx.boss.on('error', (error: Error) => {
      this.ctx.logger.error(error.message, { err: error })
    })
  }

  async start(): Promise<void> {
    this.ctx.logger.info('starting pg-boss...')
    await this.ctx.boss.start()
    await this.ctx.boss.createQueue(BUILDING_UPGRADE_FINISH_QUEUE)
    await this.ctx.boss.createQueue(TECHNOLOGY_RESEARCH_FINISH_QUEUE)
    await this.ctx.boss.createQueue(TROOP_RECRUIT_PROGRESS_QUEUE, { policy: 'stately' })
    await this.ctx.boss.createQueue(DEFENSE_BUILD_PROGRESS_QUEUE, { policy: 'stately' })
    await this.ctx.boss.createQueue(TROOP_MOVEMENT_FINISH_QUEUE)
    await this.ctx.boss.createQueue(COMBAT_ROUND_ADVANCE_QUEUE)
    await this.ctx.boss.createQueue(CITY_RESOURCES_GATHER_QUEUE, { policy: 'stately' })
    await this.ctx.boss.createQueue(OUTPOST_RESOURCES_GATHER_QUEUE, { policy: 'stately' })
    await this.ctx.boss.createQueue(REPORT_CLEANUP_QUEUE, { policy: 'stately' })
    await this.ctx.boss.createQueue(CHAT_CLEANUP_QUEUE, { policy: 'stately' })
    await this.ctx.boss.createQueue(RANKING_COMPUTE_QUEUE, { policy: 'stately' })
    await this.ctx.boss.createQueue(EXCHANGE_ORDER_EXPIRE_QUEUE, { policy: 'stately' })
    await this.ctx.boss.createQueue(SYSTEM_PLAYER_TICK_QUEUE, { policy: 'stately' })
    await this.ctx.boss.createQueue(BATTLE_RECORD_BACKFILL_QUEUE, { policy: 'stately' })
    await this.ctx.boss.createQueue(OBJECTIVE_RECOMPUTE_QUEUE, { policy: 'stately' })
    await this.ctx.boss.createQueue(SITE_MAINTAIN_QUEUE, { policy: 'stately' })
    await this.ctx.boss.createQueue(SITE_EVENT_EXPIRE_QUEUE)
    await this.ctx.boss.createQueue(FIELD_POST_EXPIRE_QUEUE)
    await this.ctx.boss.createQueue(TERRITORY_PASSAGE_QUEUE, { policy: 'stately' })
    await this.ctx.boss.createQueue(FIELD_ENCOUNTER_QUEUE, { policy: 'stately' })
    await this.ctx.boss.createQueue(WORLD_EVENT_TICK_QUEUE, { policy: 'stately' })
    await this.ctx.boss.createQueue(WORLD_EVENT_TRANSITION_QUEUE)
    await this.ctx.boss.createQueue(WORLD_EVENT_HORDE_WAVE_QUEUE, { policy: 'stately' })
    await this.ctx.boss.createQueue(GUILD_TICK_QUEUE, { policy: 'stately' })
    await this.ctx.boss.createQueue(GUILD_BOOST_FADE_QUEUE, { policy: 'stately' })
    await this.ctx.boss.createQueue(OCCUPATION_TICK_QUEUE, { policy: 'stately' })
    await this.ctx.boss.createQueue(ROUTE_CHECK_QUEUE, { policy: 'stately' })
    await this.ctx.boss.createQueue(TROOP_UPKEEP_QUEUE, { policy: 'stately' })
    await this.ctx.boss.createQueue(SESSION_PURGE_QUEUE, { policy: 'stately' })
    for (const queue of Object.values(RELIC_JOB_QUEUES)) {
      await this.ctx.boss.createQueue(queue)
    }
    for (const queue of Object.values(TERRAFORM_JOB_QUEUES)) {
      await this.ctx.boss.createQueue(queue)
    }
    await applyShortJobRetention(this.ctx.boss, this.ctx.logger)
    this.started = true
    this.ctx.logger.info('pg-boss started', { schema: PGBOSS_SCHEMA })
  }

  async stop(): Promise<void> {
    this.ctx.logger.info('stopping pg-boss...')
    this.started = false
    await this.ctx.boss.stop({ graceful: true })
    this.ctx.logger.info('pg-boss stopped')
  }

  getBoss(): PgBoss {
    return this.ctx.boss
  }

  async work<ReqData, ResData = unknown, const O extends WorkOptions = WorkOptions>(
    name: string,
    options: O,
    handler: WorkHandlerFor<O, ReqData, ResData>
  ): Promise<string> {
    return this.ctx.boss.work(name, options, handler)
  }

  async scheduleBuildingUpgradeFinish(args: {
    player_id: string
    city_id: string
    building_id: string
    level: number
    execute_at: number
    started_at?: number
  }): Promise<string | null> {
    return scheduleBuildingUpgradeFinish(this.ctx, args)
  }

  async cancelBuildingUpgradeFinish(args: { city_id: string }): Promise<void> {
    return cancelBuildingUpgradeFinish(this.ctx, args)
  }

  async getPendingBuildingUpgrade(args: { city_id: string }): Promise<PendingBuildingUpgrade | null> {
    return getPendingBuildingUpgrade(this.ctx, args)
  }

  async scheduleTechnologyResearchFinish(args: {
    player_id: string
    city_id: string
    technology_id: string
    level: number
    execute_at: number
    started_at?: number
  }): Promise<string | null> {
    return scheduleTechnologyResearchFinish(this.ctx, args)
  }

  async cancelTechnologyResearchFinish(args: { player_id: string }): Promise<void> {
    return cancelTechnologyResearchFinish(this.ctx, args)
  }

  async getPendingTechnologyResearch(args: { player_id: string }): Promise<PendingTechnologyResearch | null> {
    return getPendingTechnologyResearch(this.ctx, args)
  }

  async scheduleTroopRecruitProgress(args: TroopRecruitProgressJobData & {
    execute_at: number
  }): Promise<string | null> {
    return scheduleTroopRecruitProgress(this.ctx, args)
  }

  async cancelTroopRecruitProgress(args: { city_id: string }): Promise<void> {
    return cancelTroopRecruitProgress(this.ctx, args)
  }

  async getPendingTroopRecruitProgress(args: { city_id: string }): Promise<PendingTroopRecruitProgress | null> {
    return getPendingTroopRecruitProgress(this.ctx, args)
  }

  async scheduleDefenseBuildProgress(args: DefenseBuildProgressJobData & {
    execute_at: number
  }): Promise<string | null> {
    return scheduleDefenseBuildProgress(this.ctx, args)
  }

  async cancelDefenseBuildProgress(args: { city_id: string }): Promise<void> {
    return cancelDefenseBuildProgress(this.ctx, args)
  }

  async getPendingDefenseBuildProgress(args: { city_id: string }): Promise<PendingDefenseBuildProgress | null> {
    return getPendingDefenseBuildProgress(this.ctx, args)
  }

  async scheduleTroopMovementFinish(args: {
    player_id: string
    movement_id: string
    execute_at: number
  }): Promise<string | null> {
    return scheduleTroopMovementFinish(this.ctx, args)
  }

  async cancelTroopMovementFinish(args: { movement_id: string }): Promise<void> {
    return cancelTroopMovementFinish(this.ctx, args)
  }

  async getPendingTroopMovementFinish(args: { movement_id: string }): Promise<PendingTroopMovementFinish | null> {
    return getPendingTroopMovementFinish(this.ctx, args)
  }

  async scheduleCityResourcesGather(args: {
    execute_at: number
  }): Promise<string | null> {
    return scheduleCityResourcesGather(this.ctx, args)
  }

  async getPendingCityResourcesGather(): Promise<PendingCityResourcesGather | null> {
    return getPendingCityResourcesGather(this.ctx)
  }

  async ensureCityResourcesGatherScheduled(args: {
    execute_at: number
  }): Promise<string | null> {
    return ensureCityResourcesGatherScheduled(this.ctx, args)
  }

  async scheduleOutpostResourcesGather(args: {
    execute_at: number
  }): Promise<string | null> {
    return scheduleOutpostResourcesGather(this.ctx, args)
  }

  async getPendingOutpostResourcesGather(): Promise<PendingOutpostResourcesGather | null> {
    return getPendingOutpostResourcesGather(this.ctx)
  }

  async ensureOutpostResourcesGatherScheduled(args: {
    execute_at: number
  }): Promise<string | null> {
    return ensureOutpostResourcesGatherScheduled(this.ctx, args)
  }

  async scheduleReportCleanup(args: {
    execute_at: number
  }): Promise<string | null> {
    return scheduleReportCleanup(this.ctx, args)
  }

  async getPendingReportCleanup(): Promise<PendingReportCleanup | null> {
    return getPendingReportCleanup(this.ctx)
  }

  async ensureReportCleanupScheduled(args: {
    execute_at: number
  }): Promise<string | null> {
    return ensureReportCleanupScheduled(this.ctx, args)
  }

  async scheduleChatCleanup(args: {
    execute_at: number
  }): Promise<string | null> {
    return scheduleChatCleanup(this.ctx, args)
  }

  async getPendingChatCleanup(): Promise<PendingChatCleanup | null> {
    return getPendingChatCleanup(this.ctx)
  }

  async ensureChatCleanupScheduled(args: {
    execute_at: number
  }): Promise<string | null> {
    return ensureChatCleanupScheduled(this.ctx, args)
  }

  async scheduleRankingCompute(args: {
    execute_at: number
  }): Promise<string | null> {
    return scheduleRankingCompute(this.ctx, args)
  }

  async getPendingRankingCompute(): Promise<PendingRankingCompute | null> {
    return getPendingRankingCompute(this.ctx)
  }

  async ensureRankingComputeScheduled(args: {
    execute_at: number
  }): Promise<string | null> {
    return ensureRankingComputeScheduled(this.ctx, args)
  }

  async scheduleObjectiveRecompute(args: {
    rebuild_counters: boolean
    execute_at: number
  }): Promise<string | null> {
    return scheduleObjectiveRecompute(this.ctx, args)
  }

  async ensureBattleRecordBackfillScheduled(args: {
    execute_at: number
  }): Promise<string | null> {
    return ensureBattleRecordBackfillScheduled(this.ctx, args)
  }

  async scheduleExchangeOrderExpire(args: {
    execute_at: number
  }): Promise<string | null> {
    return scheduleExchangeOrderExpire(this.ctx, args)
  }

  async getPendingExchangeOrderExpire(): Promise<PendingExchangeOrderExpire | null> {
    return getPendingExchangeOrderExpire(this.ctx)
  }

  async ensureExchangeOrderExpireScheduled(args: {
    execute_at: number
  }): Promise<string | null> {
    return ensureExchangeOrderExpireScheduled(this.ctx, args)
  }

  async scheduleSystemPlayerTick(args: {
    execute_at: number
    tick_index: number
  }): Promise<string | null> {
    return scheduleSystemPlayerTick(this.ctx, args)
  }

  async getPendingSystemPlayerTick(): Promise<PendingSystemPlayerTick | null> {
    return getPendingSystemPlayerTick(this.ctx)
  }

  async ensureSystemPlayerTickScheduled(args: {
    execute_at: number
    tick_index: number
  }): Promise<string | null> {
    return ensureSystemPlayerTickScheduled(this.ctx, args)
  }

  async scheduleSiteMaintain(args: { execute_at: number }): Promise<string | null> {
    return scheduleSiteMaintain(this.ctx, args)
  }

  async ensureSiteMaintainScheduled(args: { execute_at: number }): Promise<string | null> {
    return ensureSiteMaintainScheduled(this.ctx, args)
  }

  async scheduleSiteEventExpire(args: { site_event_id: string, execute_at: number }): Promise<string | null> {
    return scheduleSiteEventExpire(this.ctx, args)
  }

  async scheduleFieldPostExpire(args: { post_id: string, execute_at: number }): Promise<string | null> {
    return scheduleFieldPostExpire(this.ctx, args)
  }

  async scheduleTerritoryPassage(args: { movement_id: string, owner_player_id: string, execute_at: number }): Promise<string | null> {
    return scheduleTerritoryPassage(this.ctx, args)
  }

  async scheduleFieldEncounter(args: { movement_id: string, x: number, y: number, execute_at: number }): Promise<string | null> {
    return scheduleFieldEncounter(this.ctx, args)
  }

  async scheduleRelicJob(args: RelicJobData & { execute_at: number }): Promise<string | null> {
    return scheduleRelicJob(this.ctx, args)
  }

  async scheduleTerraformJob(args: TerraformJobData & { execute_at: number }): Promise<string | null> {
    return scheduleTerraformJob(this.ctx, args)
  }

  async scheduleOccupationTick(args: { execute_at: number }): Promise<string | null> {
    return scheduleOccupationTick(this.ctx, args)
  }

  async ensureOccupationTickScheduled(args: { execute_at: number }): Promise<string | null> {
    return ensureOccupationTickScheduled(this.ctx, args)
  }

  async scheduleTroopUpkeep(args: { execute_at: number }): Promise<string | null> {
    return scheduleTroopUpkeep(this.ctx, args)
  }

  async ensureTroopUpkeepScheduled(args: { execute_at: number }): Promise<string | null> {
    return ensureTroopUpkeepScheduled(this.ctx, args)
  }

  async scheduleGuildTick(args: { execute_at: number }): Promise<string | null> {
    return scheduleGuildTick(this.ctx, args)
  }

  async ensureGuildTickScheduled(args: { execute_at: number }): Promise<string | null> {
    return ensureGuildTickScheduled(this.ctx, args)
  }

  async scheduleGuildBoostFade(args: { execute_at: number }): Promise<string | null> {
    return scheduleGuildBoostFade(this.ctx, args)
  }

  async ensureGuildBoostFadeScheduled(args: { execute_at: number }): Promise<string | null> {
    return ensureGuildBoostFadeScheduled(this.ctx, args)
  }

  async scheduleRouteCheck(args: { execute_at: number }): Promise<string | null> {
    return scheduleRouteCheck(this.ctx, args)
  }

  async ensureRouteCheckScheduled(args: { execute_at: number }): Promise<string | null> {
    return ensureRouteCheckScheduled(this.ctx, args)
  }

  async getPendingRouteCheck(): Promise<number | null> {
    return getPendingRouteCheck(this.ctx)
  }

  async scheduleSessionPurge(args: { execute_at: number }): Promise<string | null> {
    return scheduleSessionPurge(this.ctx, args)
  }

  async ensureSessionPurgeScheduled(args: { execute_at: number }): Promise<string | null> {
    return ensureSessionPurgeScheduled(this.ctx, args)
  }

  async isReady(): Promise<boolean> {
    if (!this.started) {
      return false
    }
    try {
      return (await this.ctx.boss.getQueue(SESSION_PURGE_QUEUE)) !== null
    } catch {
      return false
    }
  }

  async scheduleWorldEventTick(args: { execute_at: number }): Promise<string | null> {
    return scheduleWorldEventTick(this.ctx, args)
  }

  async ensureWorldEventTickScheduled(args: { execute_at: number }): Promise<string | null> {
    return ensureWorldEventTickScheduled(this.ctx, args)
  }

  async scheduleWorldEventTransition(args: { world_event_id: string, to: WorldEventStatus, execute_at: number }): Promise<string | null> {
    return scheduleWorldEventTransition(this.ctx, args)
  }

  async scheduleHordeWave(args: { world_event_id: string, wave: number, execute_at: number }): Promise<string | null> {
    return scheduleHordeWave(this.ctx, args)
  }

  async scheduleCombatRoundAdvance(args: {
    battle_id: string
    round: number
    execute_at: number
  }): Promise<string | null> {
    return scheduleCombatRoundAdvance(this.ctx, args)
  }
}

export const createJobQueue = ({
  logger,
  connectionString
}: {
  logger: AppLogger
  connectionString?: string
}): JobQueue => {
  return new JobQueue({
    logger,
    connectionString
  })
}
