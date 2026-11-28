import { Factory } from '#adapter/factory'
import { loadSiteWorld } from '#app/command/site/world'
import { AppEvent } from '#core/events'
import { nearestFreeCell } from '#core/site/placement'

/**
 * A city or outpost was just created on `cell_id` (slice 049 « Relocation »), in the same transaction: every site on
 * that cell moves to the nearest free cell (same terrain when possible). Private sites move silently for the founder;
 * their owner gets `site:updated`.
 */
export async function relocateSitesOnCell({
  cell_id,
  at,
}: {
  cell_id: string
  at: number
}): Promise<void> {
  const repository = Factory.getRepository()
  const sites = await repository.site.listOnCell({ cell_id })
  if (sites.length === 0) {
    return
  }
  const { world } = await loadSiteWorld({ at })
  let public_moved = false
  for (const site of sites) {
    const from = world.cellAt(site.coordinates)
    const target = nearestFreeCell({
      world,
      from: site.coordinates,
      terrain: from?.terrain ?? (await repository.cell.getById(cell_id)).terrain,
    })
    if (!target) {
      await repository.site.delete(site.id)
      continue
    }
    world.addSite(target.coordinates, false)
    await repository.site.update({
      ...site,
      cell_id: target.id,
      coordinates: target.coordinates,
    })
    if (site.owner_player_id) {
      const owner = site.owner_player_id
      Factory.afterCommit(() => Factory.getEventBus().emit(AppEvent.SiteUpdated, {
        player_id: owner,
        site_id: site.id,
      }))
    } else {
      public_moved = true
    }
  }
  if (public_moved) {
    Factory.afterCommit(() => Factory.getEventBus().emit(AppEvent.WorldSitesUpdated, {}))
  }
}
