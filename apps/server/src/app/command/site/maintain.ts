import { Factory } from '#adapter/factory'
import { spawnSite } from '#app/command/site/spawn'
import { runCommand } from '#command/run'
import { AppEvent } from '#core/events'
import {
  SITE_CLEANUP_AGE_MS,
  SITE_MAINTAIN_INTERVAL_MS,
  SITE_SPAWN_PER_RUN,
  SITE_TARGET_COUNT,
} from '#core/site/constant/rules'

/**
 * Job `world.sites.maintain` (slice 049), every 30 min: deletes public sites depleted or expired more than 24 h ago,
 * then spawns up to 5 new ones while below the target; reschedules itself.
 */
export async function maintainSites({ at }: { at: number }): Promise<{ deleted: number, spawned: number }> {
  const logger = Factory.getLogger('app:command:site:maintain')
  let result = {
    deleted: 0,
    spawned: 0,
  }
  try {
    result = await runCommand('site:maintain', async () => {
      const repository = Factory.getRepository()
      const deleted = await repository.site.deleteStalePublic({ before: at - SITE_CLEANUP_AGE_MS })
      const active = await repository.site.listActivePublic({ at })
      const missing = Math.max(0, SITE_TARGET_COUNT - active.length)
      const spawned = await spawnSite({
        count: Math.min(SITE_SPAWN_PER_RUN, missing),
        at,
      })
      if (deleted > 0) {
        Factory.afterCommit(() => Factory.getEventBus().emit(AppEvent.WorldSitesUpdated, {}))
      }
      return {
        deleted,
        spawned: spawned.length,
      }
    })
    logger.info('sites maintained', result)
  } catch (err) {
    logger.error('site maintenance failed', { err })
  }
  await Factory.getJobQueue().scheduleSiteMaintain({ execute_at: at + SITE_MAINTAIN_INTERVAL_MS })
  return result
}
