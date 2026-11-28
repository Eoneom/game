import { Factory } from '#adapter/factory'
import { resolveSiteEvent } from '#app/command/expedition/resolve'
import { runCommand } from '#command/run'
import { AppEvent } from '#core/events'
import { SiteError } from '#core/site/error'

/**
 * Admin removal of a site (slice 049): its pending events resolve as « Le terrain a changé » (troops home, no effect),
 * then the row goes. Returns how many events were resolved.
 */
export async function adminDeleteSite({
  site_id,
  at,
}: {
  site_id: string
  at: number
}): Promise<number> {
  return runCommand('site:admin-delete', async () => {
    const repository = Factory.getRepository()
    const site = await repository.site.getForUpdate(site_id)
    if (!site) {
      throw new Error(SiteError.NOT_FOUND)
    }
    const pending = await repository.site_event.listPendingBySite({ site_id })
    for (const event of pending) {
      await resolveSiteEvent({
        site_event_id: event.id,
        choice_id: null,
        by: 'timeout',
        at,
        terrain_changed: true,
      })
    }
    await repository.site.delete(site_id)
    const owner = site.owner_player_id
    Factory.afterCommit(() => {
      if (owner) {
        Factory.getEventBus().emit(AppEvent.SiteUpdated, {
          player_id: owner,
          site_id,
        })
      } else {
        Factory.getEventBus().emit(AppEvent.WorldSitesUpdated, {})
      }
    })
    return pending.length
  })
}
