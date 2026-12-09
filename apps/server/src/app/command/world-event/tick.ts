import { Factory } from '#app/factory'
import { runCommand } from '#command/run'
import { transitionWorldEvent } from '#app/command/world-event/lifecycle'
import {
  closeEndedClearings,
  trackEnvironmentCoverage,
} from '#app/command/world-event/environment'
import {
  assignLegacyTracks,
  planWorldEvents,
} from '#app/command/world-event/plan'
import { checkStoryTriggers } from '#app/command/world-event/story'
import { WORLD_EVENT_TICK_INTERVAL_MS } from '#core/world-event/constant/rules'
import type { WorldEventRecord } from '#core/world-event/type'

/** The next status a due event should reach. */
const nextStatus = (event: WorldEventRecord, at: number): 'announced' | 'active' | 'finished' | null => {
  if (event.status === 'active') {
    return at >= event.ends_at ? 'finished' : null
  }
  if (event.status === 'scheduled' || event.status === 'announced') {
    if (at >= event.starts_at) {
      return 'active'
    }
    if (event.status === 'scheduled' && at >= event.announce_at) {
      return 'announced'
    }
  }
  return null
}

/**
 * The scheduler's safety net (slice 053 `world-event.tick`, every 5 min): gives the scheduled storms and mists planned
 * before slice 071 their track, applies overdue transitions (the exact jobs may have been lost), compares the
 * settlements under each drifting cloud with the previous tick (slice 071 §4), closes the ended Trouées (slice 076 §6),
 * then plans the calendar and checks the
 * story triggers unless the scheduler is paused, then reloads the modifier cache and schedules itself again. One
 * failing event never blocks the others.
 */
export async function tickWorldEvents({
  at,
  reschedule = true,
}: {
  at: number
  reschedule?: boolean
}): Promise<void> {
  const repository = Factory.getRepository()
  const logger = Factory.getLogger('app:command:world-event:tick')
  try {
    await assignLegacyTracks().catch(err => logger.error('legacy tracks failed', { err }))
    for (const event of await repository.world_event.listDue(at)) {
      let to = nextStatus(event, at)
      // An event overdue for both its start and its end (server down) still runs its start, then finishes.
      for (let step = 0; step < 3 && to; step += 1) {
        try {
          const reached = await transitionWorldEvent({
            world_event_id: event.id,
            to,
            at,
          })
          if (!reached) {
            break
          }
          const refreshed = await repository.world_event.getById(event.id)
          to = refreshed ? nextStatus(refreshed, at) : null
        } catch (err) {
          logger.error('transition failed', {
            world_event_id: event.id,
            to,
            err,
          })
          break
        }
      }
    }
    await trackEnvironmentCoverage({ at }).catch(err => logger.error('coverage tracking failed', { err }))
    await closeEndedClearings({ at }).catch(err => logger.error('clearing close failed', { err }))
    await runCommand('world-event:plan', () => planWorldEvents({ at }), { pulse: true })
    const settings = await repository.world_event.getSettings()
    if (settings.scheduler_enabled) {
      await runCommand('world-event:story-triggers', () => checkStoryTriggers({ at }), { pulse: true })
    }
    await Factory.getWorldEventService().reloadModifiers()
  } catch (err) {
    logger.error('world event tick failed', { err })
  } finally {
    if (reschedule) {
      await Factory.getJobQueue().scheduleWorldEventTick({ execute_at: at + WORLD_EVENT_TICK_INTERVAL_MS })
    }
  }
}
