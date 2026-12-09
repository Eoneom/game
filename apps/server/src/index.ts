import './load-env'
import { wireServer } from './wiring'

import { generateWorld } from '#app/command/world/generate'
import { ensureSystemPlayers } from '#app/command/player/ensure-system'
import { ensureBattleRecordBackfill } from '#app/command/player/backfill-battle-record'
import { ensureObjectiveBackfill } from '#app/command/objective/backfill'
import { ensureDockBackfill } from '#app/command/onboarding/backfill'
import { registerObjectiveListeners } from '#app/command/objective/listener'
import { STORY_QUESTS } from '#content/quests/story'
import { assertStoryQuestsValid } from '#core/objective/story'
import { EXPLORATION_CONTENT } from '#content/exploration/index'
import { validateExplorationContent } from '#content/exploration/validate'
import { ensureSites } from '#app/command/site/ensure'
import { siteWorldProblems } from '#app/command/site/validate-world'
import { WorldCellCache } from '#app/query/world/world-cells'
import { ensureRelicCopies } from '#app/command/relic/ensure'
import { RELIC_CONTENT } from '#content/relics/index'
import { validateRelicContent } from '#content/relics/validate'
import { RelicError } from '#core/relic/error'
import { ExpeditionError } from '#core/expedition/error'
import { Factory } from '#app/factory'
import { migrateToLatest } from '#adapter/database/migrate'
import { WorldError } from '#core/world/error'
import { gameTimeScale } from '#shared/game-time-scale'
import { launchServer } from '#web/http'
import { registerJobWorkers } from '#adapter/job-queue/register-workers'
import { now } from '#shared/time'
import { STORY_EVENTS } from '#content/world-events/story'
import { STORY_EVENT_TEXTS } from '#content/world-events/story-texts'
import { storyEventProblems } from '#core/world-event/story'
import { WorldEventError } from '#core/world-event/error'
import { nextGuildFadeAt } from '#app/command/guild/schedule'
import { ensureTerritoryBuilt } from '#app/command/territory/ensure-built'
import { ensureFieldPosts } from '#app/command/troop/post/ensure'
import { ensureMilitiaFull } from '#app/command/occupation/ensure-militia'
import { ensureTroopUpkeepLetter } from '#app/command/troop/upkeep-letter'

// Slice 073: the composition root registers the infrastructure before any getter of `Factory` runs.
wireServer()

// `void`: a failed boot stays an unhandled rejection on purpose, so Node prints it and exits with code 1.
void (async () => {
  const repository = Factory.getRepository()
  const jobQueue = Factory.getJobQueue()
  const logger = Factory.getLogger('index')
  if (gameTimeScale !== 1) {
    logger.warn('game time scale active', { gameTimeScale })
  }
  // Authored story quests (slices 051 / 052) must be consistent: fail fast.
  assertStoryQuestsValid(STORY_QUESTS)
  // Exploration content (slices 049 / 051): the same rules as its validation tests.
  const content_problems = validateExplorationContent(EXPLORATION_CONTENT)
  if (content_problems.length > 0) {
    logger.error('invalid exploration content', { problems: content_problems })
    throw new Error(ExpeditionError.INVALID_CONTENT)
  }
  // Relics (slices 050 / 051): checked against the exploration chains.
  const relic_problems = validateRelicContent(RELIC_CONTENT, EXPLORATION_CONTENT)
  if (relic_problems.length > 0) {
    logger.error('invalid relic content', { problems: relic_problems })
    throw new Error(RelicError.INVALID_CONTENT)
  }
  // Story world events (slices 051 / 053): relics, journal entries and quests must exist.
  const story_problems = storyEventProblems(STORY_EVENTS, STORY_EVENT_TEXTS, {
    relic_powers: Object.fromEntries(RELIC_CONTENT.relics.map(relic => [
      relic.code,
      relic.powers.map(power => power.id),
    ])),
    journal_entries: EXPLORATION_CONTENT.source.world_entries.map(entry => entry.id),
    quest_codes: STORY_QUESTS.map(quest => quest.code),
  })
  if (story_problems.length > 0) {
    logger.error('invalid story world events', { problems: story_problems })
    throw new Error(WorldEventError.INVALID_STORY_EVENTS)
  }
  await repository.connect()
  await migrateToLatest()
  // Slice 065: the territory table from the cities and permanent outposts, once, before anything reads it.
  await ensureTerritoryBuilt({ at: now() })
  // Slice 052: once slice 054's battle record backfill is done, before the jobs start.
  await ensureObjectiveBackfill({ at: now() })
  // Slice 066: revealed dock entries of existing players, as seen; reads the Guide position backfilled just above.
  await ensureDockBackfill({ at: now() })
  await jobQueue.start()
  // Slice 068: existing human field stacks become halt posts, once, silently (their expiry jobs need the queue).
  await ensureFieldPosts({ at: now() })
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
  // Slice 055: read the world generated above (a job may have looked at the empty table before).
  WorldCellCache.reset()
  // Every site type and chain anchor needs a candidate cell on this world (slice 055 §9).
  const site_problems = await siteWorldProblems({ at: now() })
  if (site_problems.length > 0) {
    logger.error('site rules without candidate cell', { problems: site_problems })
    throw new Error(ExpeditionError.INVALID_CONTENT)
  }

  // Slice 049: public sites, filled at once on an empty world, then refilled every 30 min.
  try {
    await ensureSites({ at: now() })
  } catch (err) {
    logger.error('site boot fill failed', { err })
  }
  await jobQueue.ensureSiteMaintainScheduled({ execute_at: now() + 60_000 })

  // Slice 050: the 3 copies of each relic, added at boot for new relics.
  await ensureRelicCopies()

  try {
    await ensureSystemPlayers()
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } catch (err: any) {
    logger.error(err.message)
  }

  // Slice 053: world events. `WORLD_EVENT_SCHEDULER_ENABLED=false` forces the pause (tests, dev).
  if (process.env.WORLD_EVENT_SCHEDULER_ENABLED === 'false') {
    await repository.world_event.setSchedulerEnabled(false)
    logger.warn('world event scheduler paused by WORLD_EVENT_SCHEDULER_ENABLED=false')
  }
  await Factory.getWorldEventService().reloadModifiers()
  await jobQueue.ensureWorldEventTickScheduled({ execute_at: now() })

  // Slice 070: the militia starts full once (data step), then the occupation sweep.
  await ensureMilitiaFull({ at: now() })
  await jobQueue.ensureOccupationTickScheduled({ execute_at: now() })

  // Slice 056: guild board sweep now, boost fade at the next 04:00 Europe/Paris.
  await jobQueue.ensureGuildTickScheduled({ execute_at: now() })
  await jobQueue.ensureGuildBoostFadeScheduled({ execute_at: nextGuildFadeAt(now()) })
  // Slice 061: resource route departures, checked now then every 5 game minutes.
  await jobQueue.ensureRouteCheckScheduled({ execute_at: now() })
  // Slice 077: the rollout Letter once, then the upkeep charged every game minute.
  await ensureTroopUpkeepLetter({ at: now() })
  await jobQueue.ensureTroopUpkeepScheduled({ execute_at: now() })
  // Slice 062: expired sessions purged now, then daily.
  await jobQueue.ensureSessionPurgeScheduled({ execute_at: now() })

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
