import './load-env'

import { generateWorld } from '#app/command/world/generate'
import { ensureSystemPlayers } from '#app/command/player/ensure-system'
import { ensureBattleRecordBackfill } from '#app/command/player/backfill-battle-record'
import { ensureObjectiveBackfill } from '#app/command/objective/backfill'
import { registerObjectiveListeners } from '#app/command/objective/listener'
import { STORY_QUESTS } from '#content/quests/story'
import { assertStoryQuestsValid } from '#core/objective/story'
import { Factory } from '#adapter/factory'
import { migrateToLatest } from '#adapter/database/migrate'
import { WorldError } from '#core/world/error'
import { gameTimeScale } from '#shared/game-time-scale'
import { launchServer } from '#web/http'
import { registerJobWorkers } from '#adapter/job-queue/register-workers'
import { now } from '#shared/time'

(async () => {
  const repository = Factory.getRepository()
  const jobQueue = Factory.getJobQueue()
  const logger = Factory.getLogger('index')
  if (gameTimeScale !== 1) {
    logger.warn('game time scale active', { gameTimeScale })
  }
  // Authored story quests (slices 051 / 052) must be consistent: fail fast.
  assertStoryQuestsValid(STORY_QUESTS)
  await repository.connect()
  await migrateToLatest()
  // Slice 052: once slice 054's battle record backfill is done, before the jobs start.
  await ensureObjectiveBackfill({ at: now() })
  await jobQueue.start()
  await registerJobWorkers(jobQueue)
  await jobQueue.ensureCityResourcesGatherScheduled({ execute_at: now() })
  await jobQueue.ensureOutpostResourcesGatherScheduled({ execute_at: now() })
  await jobQueue.ensureReportCleanupScheduled({ execute_at: now() })
  await jobQueue.ensureChatCleanupScheduled({ execute_at: now() })
  await jobQueue.ensureRankingComputeScheduled({ execute_at: now() })
  await jobQueue.ensureExchangeOrderExpireScheduled({ execute_at: now() })
  await ensureBattleRecordBackfill({ execute_at: now() })

  try {
    await generateWorld()
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } catch (err: any) {
    if (err.message !== WorldError.ALREADY_EXISTS) {
      logger.error(err.message)
    }
  }

  try {
    await ensureSystemPlayers()
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } catch (err: any) {
    logger.error(err.message)
  }

  await jobQueue.ensureSystemPlayerTickScheduled({
    execute_at: now(),
    tick_index: 0
  })

  registerObjectiveListeners(Factory.getEventBus())

  launchServer({
    logger: Factory.getLogger('web:http'),
    eventBus: Factory.getEventBus()
  })

  let shutting_down = false
  const shutdown = async () => {
    if (shutting_down) {
      return
    }
    shutting_down = true
    logger.info('shutting down...')
    try {
      await jobQueue.stop()
    } catch (err) {
      logger.error('failed to stop job queue', { err })
    }
    process.exit(0)
  }
  process.on('SIGTERM', () => {
    void shutdown()
  })
  process.on('SIGINT', () => {
    void shutdown()
  })
})()
