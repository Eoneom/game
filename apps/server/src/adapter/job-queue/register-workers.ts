import {
  BUILDING_UPGRADE_FINISH_QUEUE,
  type BuildingUpgradeFinishJobData,
  CITY_RESOURCES_GATHER_QUEUE,
  type CityResourcesGatherJobData,
  JobQueue as PgBossJobQueue,
  OUTPOST_RESOURCES_GATHER_QUEUE,
  type OutpostResourcesGatherJobData,
  REPORT_CLEANUP_QUEUE,
  type ReportCleanupJobData,
  CHAT_CLEANUP_QUEUE,
  type ChatCleanupJobData,
  RANKING_COMPUTE_QUEUE,
  type RankingComputeJobData,
  EXCHANGE_ORDER_EXPIRE_QUEUE,
  type ExchangeOrderExpireJobData,
  SYSTEM_PLAYER_TICK_QUEUE,
  type SystemPlayerTickJobData,
  TECHNOLOGY_RESEARCH_FINISH_QUEUE,
  type TechnologyResearchFinishJobData,
  TROOP_MOVEMENT_FINISH_QUEUE,
  TROOP_RECRUIT_PROGRESS_QUEUE,
  type TroopMovementFinishJobData,
  type TroopRecruitProgressJobData,
  COMBAT_ROUND_ADVANCE_QUEUE,
  type CombatRoundAdvanceJobData,
  BATTLE_RECORD_BACKFILL_QUEUE,
  type BattleRecordBackfillJobData,
  OBJECTIVE_RECOMPUTE_QUEUE,
  type ObjectiveRecomputeJobData,
  DEFENSE_BUILD_PROGRESS_QUEUE,
  type DefenseBuildProgressJobData,
  SITE_MAINTAIN_QUEUE,
  type SiteMaintainJobData,
  SITE_EVENT_EXPIRE_QUEUE,
  type SiteEventExpireJobData,
  FIELD_POST_EXPIRE_QUEUE,
  type FieldPostExpireJobData,
  TERRITORY_PASSAGE_QUEUE,
  type TerritoryPassageJobData,
  FIELD_ENCOUNTER_QUEUE,
  type FieldEncounterJobData,
  RELIC_JOB_QUEUES,
  TERRAFORM_JOB_QUEUES,
  WORLD_EVENT_HORDE_WAVE_QUEUE,
  WORLD_EVENT_TICK_QUEUE,
  WORLD_EVENT_TRANSITION_QUEUE,
  type WorldEventHordeWaveJobData,
  type WorldEventTickJobData,
  type WorldEventTransitionJobData,
} from '#adapter/job-queue'
import { finishRelicRebuild } from '#app/command/relic/rebuild'
import { finishRelicStudy } from '#app/command/relic/study'
import { endRelicEffect } from '#app/command/relic/activate'
import { runRelicWorldTrigger } from '#app/command/relic/world-trigger'
import { arriveRelicTransfer } from '#app/command/relic/transfer'
import type {
  JobQueue,
  RelicJobData,
  TerraformJobData,
} from '#app/port/job-queue'
import { finishTerraformProject } from '#app/command/terraform/project'
import { finishTerraformWork } from '#app/command/terraform/work'
import { finishBuildingUpgrade } from '#app/command/building/finish-upgrade'
import { finishTechnologyResearch } from '#app/command/technology/finish-research'
import { sagaFinishOneMovement } from '#app/saga/finish/movement'
import { progressTroopRecruitment } from '#app/command/troop/progress-recruit'
import { progressDefenseBuild } from '#app/command/defense/progress-build'
import { progressGatherAllCities } from '#app/command/city/progress-gather-all'
import { progressGatherAllPermanentOutposts } from '#app/command/outpost/progress-gather-all'
import { cleanupOldReadReports } from '#app/command/communication/report/cleanup-old-read'
import { cleanupCommunicationChat } from '#app/command/communication/chat/cleanup'
import { tickSystemPlayers } from '#app/command/player/system/tick'
import { computeRankings } from '#app/command/ranking/compute'
import { expireExchangeOrders } from '#app/command/exchange/expire'
import { advanceCombatRound } from '#app/command/combat/advance-round'
import { backfillBattleRecords } from '#app/command/player/backfill-battle-record'
import { recomputeAllObjectives } from '#app/command/objective/admin'
import { maintainSites } from '#app/command/site/maintain'
import { expireSiteEvent } from '#app/command/expedition/resolve'
import { expireFieldPost } from '#app/command/troop/post/actions'
import { sendTerritoryPassageAlert } from '#app/command/territory/passage'
import { runFieldEncounter } from '#app/command/troop/encounter'
import { tickWorldEvents } from '#app/command/world-event/tick'
import {
  GUILD_BOOST_FADE_QUEUE,
  GUILD_TICK_QUEUE,
  type GuildJobData,
} from '#adapter/job-queue/guild/jobs'
import {
  runGuildBoostFade,
  runGuildTick,
} from '#app/command/guild/schedule'
import {
  OCCUPATION_TICK_QUEUE,
  type OccupationTickJobData,
} from '#adapter/job-queue/occupation/jobs'
import { runOccupationTick } from '#app/command/occupation/tick'
import {
  ROUTE_CHECK_QUEUE,
  type RouteCheckJobData,
} from '#adapter/job-queue/route/check'
import { runRouteCheck } from '#app/command/route/check'
import {
  TROOP_UPKEEP_QUEUE,
  type TroopUpkeepJobData,
} from '#adapter/job-queue/troop/upkeep'
import { runUpkeepTick } from '#app/command/troop/upkeep-tick'
import {
  SESSION_PURGE_QUEUE,
  type SessionPurgeJobData,
} from '#adapter/job-queue/auth/purge-sessions'
import { purgeExpiredSessions } from '#app/command/auth/purge'
import { transitionWorldEvent } from '#app/command/world-event/lifecycle'
import { spawnHordeWave } from '#app/command/world-event/horde'
import { Factory } from '#app/factory'
import { rareQueueWorkOptions, type RareQueueWorkOptions } from '#adapter/job-queue/polling'

const asPgBossJobQueue = (queue: JobQueue): PgBossJobQueue => {
  if (!(queue instanceof PgBossJobQueue)) {
    throw new Error('expected pg-boss JobQueue adapter')
  }
  return queue
}

export const registerJobWorkers = async (jobQueue: JobQueue = Factory.getJobQueue()): Promise<void> => {
  const queue = asPgBossJobQueue(jobQueue)
  const logger = Factory.getLogger('adapter:job-queue:register-workers')

  await queue.work<BuildingUpgradeFinishJobData, void, { includeMetadata: true }>(
    BUILDING_UPGRADE_FINISH_QUEUE,
    { includeMetadata: true },
    async (jobs) => {
      for (const job of jobs) {
        const data = job.data
        if (!data) {
          logger.warn('building upgrade finish job missing data', { job_id: job.id })
          continue
        }

        logger.info('processing building upgrade finish', {
          job_id: job.id,
          city_id: data.city_id,
          building_id: data.building_id
        })

        await finishBuildingUpgrade({
          player_id: data.player_id,
          city_id: data.city_id,
          building_id: data.building_id,
          level: data.level,
          upgraded_at: job.startAfter.getTime()
        })
      }
    }
  )

  await queue.work<TechnologyResearchFinishJobData, void, { includeMetadata: true }>(
    TECHNOLOGY_RESEARCH_FINISH_QUEUE,
    { includeMetadata: true },
    async (jobs) => {
      for (const job of jobs) {
        const data = job.data
        if (!data) {
          logger.warn('technology research finish job missing data', { job_id: job.id })
          continue
        }

        logger.info('processing technology research finish', {
          job_id: job.id,
          player_id: data.player_id,
          technology_id: data.technology_id
        })

        await finishTechnologyResearch({
          player_id: data.player_id,
          city_id: data.city_id,
          technology_id: data.technology_id,
          level: data.level,
          researched_at: job.startAfter.getTime(),
        })
      }
    }
  )

  await queue.work<TroopRecruitProgressJobData, void, { includeMetadata: true }>(
    TROOP_RECRUIT_PROGRESS_QUEUE,
    { includeMetadata: true },
    async (jobs) => {
      for (const job of jobs) {
        const data = job.data
        if (!data) {
          logger.warn('troop recruit progress job missing data', { job_id: job.id })
          continue
        }

        logger.info('processing troop recruit progress', {
          job_id: job.id,
          city_id: data.city_id,
          troop_id: data.troop_id,
          remaining_count: data.remaining_count
        })

        await progressTroopRecruitment({
          player_id: data.player_id,
          city_id: data.city_id,
          troop_id: data.troop_id,
          remaining_count: data.remaining_count,
          finish_at: data.finish_at,
          started_at: data.started_at,
          last_progress: data.last_progress,
          total_count: data.total_count,
        })
      }
    }
  )

  await queue.work<DefenseBuildProgressJobData, void, { includeMetadata: true }>(
    DEFENSE_BUILD_PROGRESS_QUEUE,
    { includeMetadata: true },
    async (jobs) => {
      for (const job of jobs) {
        const data = job.data
        if (!data) {
          logger.warn('defense build progress job missing data', { job_id: job.id })
          continue
        }

        logger.info('processing defense build progress', {
          job_id: job.id,
          city_id: data.city_id,
          defense_code: data.defense_code
        })

        await progressDefenseBuild({
          player_id: data.player_id,
          city_id: data.city_id,
          defense_code: data.defense_code,
          remaining_count: data.remaining_count,
          finish_at: data.finish_at,
          started_at: data.started_at,
          last_progress: data.last_progress,
          total_count: data.total_count,
        })
      }
    }
  )

  await queue.work<TroopMovementFinishJobData, void, { includeMetadata: true }>(
    TROOP_MOVEMENT_FINISH_QUEUE,
    { includeMetadata: true },
    async (jobs) => {
      for (const job of jobs) {
        const data = job.data
        if (!data) {
          logger.warn('troop movement finish job missing data', { job_id: job.id })
          continue
        }

        logger.info('processing troop movement finish', {
          job_id: job.id,
          player_id: data.player_id,
          movement_id: data.movement_id
        })

        await sagaFinishOneMovement({
          player_id: data.player_id,
          movement_id: data.movement_id,
          arrived_at: job.startAfter.getTime(),
        })
      }
    }
  )

  await queue.work<CityResourcesGatherJobData, void, { includeMetadata: true }>(
    CITY_RESOURCES_GATHER_QUEUE,
    { includeMetadata: true },
    async (jobs) => {
      for (const job of jobs) {
        logger.debug('processing city resources gather', { job_id: job.id })
        await progressGatherAllCities()
      }
    }
  )

  await queue.work<OutpostResourcesGatherJobData, void, { includeMetadata: true }>(
    OUTPOST_RESOURCES_GATHER_QUEUE,
    { includeMetadata: true },
    async (jobs) => {
      for (const job of jobs) {
        logger.debug('processing outpost resources gather', { job_id: job.id })
        await progressGatherAllPermanentOutposts()
      }
    }
  )

  await queue.work<ReportCleanupJobData, void, RareQueueWorkOptions>(
    REPORT_CLEANUP_QUEUE,
    rareQueueWorkOptions(REPORT_CLEANUP_QUEUE),
    async (jobs) => {
      for (const job of jobs) {
        logger.info('processing report cleanup', { job_id: job.id })
        await cleanupOldReadReports()
      }
    }
  )

  await queue.work<ChatCleanupJobData, void, RareQueueWorkOptions>(
    CHAT_CLEANUP_QUEUE,
    rareQueueWorkOptions(CHAT_CLEANUP_QUEUE),
    async (jobs) => {
      for (const job of jobs) {
        logger.info('processing chat cleanup', { job_id: job.id })
        await cleanupCommunicationChat()
      }
    }
  )

  await queue.work<RankingComputeJobData, void, RareQueueWorkOptions>(
    RANKING_COMPUTE_QUEUE,
    rareQueueWorkOptions(RANKING_COMPUTE_QUEUE),
    async (jobs) => {
      for (const job of jobs) {
        logger.info('processing ranking compute', { job_id: job.id })
        await computeRankings()
      }
    }
  )

  await queue.work<ExchangeOrderExpireJobData, void, RareQueueWorkOptions>(
    EXCHANGE_ORDER_EXPIRE_QUEUE,
    rareQueueWorkOptions(EXCHANGE_ORDER_EXPIRE_QUEUE),
    async (jobs) => {
      for (const job of jobs) {
        logger.info('processing exchange order expire', { job_id: job.id })
        await expireExchangeOrders()
      }
    }
  )

  const tick_logger = Factory.getTickLogger('adapter:job-queue:register-workers')

  await queue.work<SystemPlayerTickJobData, void, RareQueueWorkOptions>(
    SYSTEM_PLAYER_TICK_QUEUE,
    rareQueueWorkOptions(SYSTEM_PLAYER_TICK_QUEUE),
    async (jobs) => {
      for (const job of jobs) {
        const tick_index = job.data?.tick_index ?? 0
        tick_logger.debug('processing system player tick', {
          job_id: job.id,
          tick_index
        })
        await tickSystemPlayers({ tick_index })
      }
    }
  )

  await queue.work<CombatRoundAdvanceJobData, void, { includeMetadata: true }>(
    COMBAT_ROUND_ADVANCE_QUEUE,
    { includeMetadata: true },
    async (jobs) => {
      for (const job of jobs) {
        const data = job.data
        if (!data) {
          logger.warn('combat round advance job missing data', { job_id: job.id })
          continue
        }

        logger.info('processing combat round advance', {
          job_id: job.id,
          battle_id: data.battle_id,
          round: data.round,
        })

        await advanceCombatRound({
          battle_id: data.battle_id,
          round: data.round,
          advanced_at: job.startAfter.getTime(),
        })
      }
    }
  )

  await queue.work<BattleRecordBackfillJobData, void, RareQueueWorkOptions>(
    BATTLE_RECORD_BACKFILL_QUEUE,
    rareQueueWorkOptions(BATTLE_RECORD_BACKFILL_QUEUE),
    async (jobs) => {
      for (const job of jobs) {
        logger.info('processing battle record backfill', { job_id: job.id })
        await backfillBattleRecords()
      }
    }
  )

  await queue.work<ObjectiveRecomputeJobData, void, RareQueueWorkOptions>(
    OBJECTIVE_RECOMPUTE_QUEUE,
    rareQueueWorkOptions(OBJECTIVE_RECOMPUTE_QUEUE),
    async (jobs) => {
      for (const job of jobs) {
        logger.info('processing objective recompute', { job_id: job.id })
        await recomputeAllObjectives({ rebuild_counters: Boolean(job.data?.rebuild_counters) })
      }
    }
  )

  await queue.work<SiteMaintainJobData, void, RareQueueWorkOptions>(
    SITE_MAINTAIN_QUEUE,
    rareQueueWorkOptions(SITE_MAINTAIN_QUEUE),
    async (jobs) => {
      for (const job of jobs) {
        logger.debug('processing site maintenance', { job_id: job.id })
        await maintainSites({ at: job.startAfter.getTime() })
      }
    }
  )

  await queue.work<SiteEventExpireJobData, void, { includeMetadata: true }>(
    SITE_EVENT_EXPIRE_QUEUE,
    { includeMetadata: true },
    async (jobs) => {
      for (const job of jobs) {
        const data = job.data
        if (!data) {
          logger.warn('site event expire job missing data', { job_id: job.id })
          continue
        }
        logger.info('processing site event expire', {
          job_id: job.id,
          site_event_id: data.site_event_id,
        })
        await expireSiteEvent({
          site_event_id: data.site_event_id,
          at: job.startAfter.getTime(),
        })
      }
    }
  )

  // Slice 064: a field post's stay ended.
  await queue.work<FieldPostExpireJobData, void, { includeMetadata: true }>(
    FIELD_POST_EXPIRE_QUEUE,
    { includeMetadata: true },
    async (jobs) => {
      for (const job of jobs) {
        if (!job.data) {
          logger.warn('field post expire job missing data', { job_id: job.id })
          continue
        }
        await expireFieldPost({
          post_id: job.data.post_id,
          at: job.startAfter.getTime(),
        })
      }
    }
  )

  // Slice 065: a hostile movement entered a territory.
  await queue.work<TerritoryPassageJobData, void, { includeMetadata: true }>(
    TERRITORY_PASSAGE_QUEUE,
    { includeMetadata: true },
    async (jobs) => {
      for (const job of jobs) {
        if (!job.data) {
          logger.warn('territory passage job missing data', { job_id: job.id })
          continue
        }
        await sendTerritoryPassageAlert({
          movement_id: job.data.movement_id,
          owner_player_id: job.data.owner_player_id,
          at: Math.max(job.startAfter.getTime(), Date.now()),
        })
      }
    }
  )

  // Slice 068: a movement enters the cell of an ambush or an interception.
  await queue.work<FieldEncounterJobData, void, { includeMetadata: true }>(
    FIELD_ENCOUNTER_QUEUE,
    { includeMetadata: true },
    async (jobs) => {
      for (const job of jobs) {
        if (!job.data) {
          logger.warn('field encounter job missing data', { job_id: job.id })
          continue
        }
        await runFieldEncounter({
          movement_id: job.data.movement_id,
          cell: {
            x: job.data.x,
            y: job.data.y,
          },
          at: Math.max(job.startAfter.getTime(), Date.now()),
        })
      }
    }
  )

  // Slice 050: relic jobs, each idempotent.
  const runRelicJob = async (data: RelicJobData, at: number): Promise<void> => {
    switch (data.kind) {
    case 'rebuild-finish':
      return finishRelicRebuild({
        copy_id: data.copy_id,
        at,
      })
    case 'study-finish':
      return finishRelicStudy({
        study_id: data.study_id,
        at,
      })
    case 'effect-end':
      return endRelicEffect({ effect_id: data.effect_id })
    case 'world-trigger':
      return runRelicWorldTrigger({
        copy_id: data.copy_id,
        power_id: data.power_id,
        player_id: data.player_id,
        at,
      })
    case 'transfer-arrive':
      return arriveRelicTransfer({
        copy_id: data.copy_id,
        at,
      })
    }
  }
  for (const queue_name of Object.values(RELIC_JOB_QUEUES)) {
    await queue.work<RelicJobData, void, { includeMetadata: true }>(
      queue_name,
      { includeMetadata: true },
      async (jobs) => {
        for (const job of jobs) {
          if (!job.data) {
            logger.warn('relic job missing data', { job_id: job.id })
            continue
          }
          logger.info('processing relic job', {
            job_id: job.id,
            ...job.data,
          })
          await runRelicJob(job.data, Math.max(Date.now(), job.startAfter.getTime()))
        }
      }
    )
  }

  // Slice 060: end of a city project or an outpost work, each idempotent.
  for (const queue_name of Object.values(TERRAFORM_JOB_QUEUES)) {
    await queue.work<TerraformJobData, void, { includeMetadata: true }>(
      queue_name,
      { includeMetadata: true },
      async (jobs) => {
        for (const job of jobs) {
          if (!job.data) {
            logger.warn('terraform job missing data', { job_id: job.id })
            continue
          }
          logger.info('processing terraform job', {
            job_id: job.id,
            ...job.data,
          })
          const at = Math.max(Date.now(), job.startAfter.getTime())
          if (job.data.kind === 'project-finish') {
            await finishTerraformProject({
              project_id: job.data.project_id,
              at,
            })
          } else {
            await finishTerraformWork({
              work_id: job.data.work_id,
              at,
            })
          }
        }
      }
    )
  }

  // Slice 053: world events. Each job re-checks the event's status under lock.
  await queue.work<WorldEventTickJobData, void, RareQueueWorkOptions>(
    WORLD_EVENT_TICK_QUEUE,
    rareQueueWorkOptions(WORLD_EVENT_TICK_QUEUE),
    async (jobs) => {
      for (const job of jobs) {
        logger.debug('processing world event tick', { job_id: job.id })
        await tickWorldEvents({ at: Math.max(Date.now(), job.startAfter.getTime()) })
      }
    }
  )

  await queue.work<WorldEventTransitionJobData, void, { includeMetadata: true }>(
    WORLD_EVENT_TRANSITION_QUEUE,
    { includeMetadata: true },
    async (jobs) => {
      for (const job of jobs) {
        const data = job.data
        if (!data || data.to === 'scheduled') {
          logger.warn('world event transition job missing data', { job_id: job.id })
          continue
        }
        logger.info('processing world event transition', {
          job_id: job.id,
          ...data,
        })
        try {
          await transitionWorldEvent({
            world_event_id: data.world_event_id,
            to: data.to,
            at: Math.max(Date.now(), job.startAfter.getTime()),
          })
        } catch (err) {
          logger.error('world event transition failed', {
            job_id: job.id,
            err,
          })
        }
      }
    }
  )

  await queue.work<WorldEventHordeWaveJobData, void, { includeMetadata: true }>(
    WORLD_EVENT_HORDE_WAVE_QUEUE,
    { includeMetadata: true },
    async (jobs) => {
      for (const job of jobs) {
        if (!job.data) {
          logger.warn('horde wave job missing data', { job_id: job.id })
          continue
        }
        logger.info('processing horde wave', {
          job_id: job.id,
          ...job.data,
        })
        await spawnHordeWave({
          world_event_id: job.data.world_event_id,
          wave: job.data.wave,
          at: Math.max(Date.now(), job.startAfter.getTime()),
        })
      }
    }
  )

  // Slice 070: occupation sweep (resistance, sabotage, automatic revolts); reschedules itself.
  await queue.work<OccupationTickJobData, void, RareQueueWorkOptions>(
    OCCUPATION_TICK_QUEUE,
    rareQueueWorkOptions(OCCUPATION_TICK_QUEUE),
    async (jobs) => {
      for (const job of jobs) {
        await runOccupationTick({ at: Math.max(Date.now(), job.startAfter.getTime()) })
      }
    }
  )

  // Slice 056: guild board sweep and daily boost fade; each reschedules itself.
  await queue.work<GuildJobData, void, RareQueueWorkOptions>(
    GUILD_TICK_QUEUE,
    rareQueueWorkOptions(GUILD_TICK_QUEUE),
    async (jobs) => {
      for (const job of jobs) {
        await runGuildTick({ at: Math.max(Date.now(), job.startAfter.getTime()) })
      }
    }
  )
  await queue.work<GuildJobData, void, RareQueueWorkOptions>(
    GUILD_BOOST_FADE_QUEUE,
    rareQueueWorkOptions(GUILD_BOOST_FADE_QUEUE),
    async (jobs) => {
      for (const job of jobs) {
        logger.info('processing guild boost fade', { job_id: job.id })
        await runGuildBoostFade({ at: Math.max(Date.now(), job.startAfter.getTime()) })
      }
    }
  )

  // Slice 061: resource route departures; reschedules itself.
  await queue.work<RouteCheckJobData, void, RareQueueWorkOptions>(
    ROUTE_CHECK_QUEUE,
    rareQueueWorkOptions(ROUTE_CHECK_QUEUE),
    async (jobs) => {
      for (const job of jobs) {
        await runRouteCheck({ at: Math.max(Date.now(), job.startAfter.getTime()) })
      }
    }
  )

  // Slice 077: troop upkeep, every game minute; reschedules itself.
  await queue.work<TroopUpkeepJobData, void, RareQueueWorkOptions>(
    TROOP_UPKEEP_QUEUE,
    rareQueueWorkOptions(TROOP_UPKEEP_QUEUE),
    async (jobs) => {
      for (const job of jobs) {
        await runUpkeepTick({ at: Math.max(Date.now(), job.startAfter.getTime()) })
      }
    }
  )

  // Slice 062: daily purge of expired sessions; reschedules itself.
  await queue.work<SessionPurgeJobData, void, RareQueueWorkOptions>(
    SESSION_PURGE_QUEUE,
    rareQueueWorkOptions(SESSION_PURGE_QUEUE),
    async (jobs) => {
      for (const job of jobs) {
        logger.info('processing session purge', { job_id: job.id })
        await purgeExpiredSessions()
      }
    }
  )

  logger.info('job workers registered')
}
