import { Factory } from '#adapter/factory'
import { resolveSiteEvent } from '#app/command/expedition/resolve'
import { loadSiteWorld } from '#app/command/site/world'
import { runCommand } from '#command/run'
import { AppEvent } from '#core/events'
import type { RelicCode } from '#core/journal/constant/arc'
import { nearestFreeCell } from '#core/site/placement'
import type { Site } from '#core/site/type'
import type { Coordinates } from '#core/world/value/coordinates'
import { id } from '#shared/identification'

/**
 * `RelicWorldPort.pickSurfacingCandidate` (slice 050 « Résurgence »): an excavation relic with at least one unclaimed
 * copy and no active surfacing site, the one with the most unclaimed copies first, then content order.
 */
export async function pickSurfacingCandidate(): Promise<RelicCode | null> {
  const repository = Factory.getRepository()
  const [
    copies,
    sites,
  ] = await Promise.all([
    repository.relic.listCopies(),
    repository.site.listAll(),
  ])
  const surfacing = new Set(sites.filter(site => site.kind === 'surfacing').map(site => site.relic_code))
  const candidates = Factory.getRelicContent().relics
    .filter(relic => relic.acquisition === 'excavate' && !surfacing.has(relic.code))
    .map((relic, order) => ({
      code: relic.code,
      order,
      unclaimed: copies.filter(copy => copy.relic_code === relic.code && copy.state === 'unclaimed').length,
    }))
    .filter(candidate => candidate.unclaimed > 0)
    .sort((a, b) => b.unclaimed - a.unclaimed || a.order - b.order)
  return candidates[0]?.code ?? null
}

/**
 * `RelicWorldPort.surfaceSite`: a `surfacing` site on that cell (or the nearest free one) with the relic and the world
 * event; anyone may attempt its dig event, as often as they like, without the chain.
 */
export async function surfaceSite({
  relic_code,
  cell,
  world_event_id,
  expires_at,
  at,
}: {
  relic_code: RelicCode
  cell: Coordinates
  world_event_id: string
  expires_at: number
  at: number
}): Promise<Site | null> {
  return runCommand('relic:surface-site', async () => {
    const { world } = await loadSiteWorld({ at })
    const exact = world.cellAt(cell)
    // A surfacing site stands on a passable cell (slice 055 §9).
    const target = exact && world.isFree(cell) && exact.isPassable()
      ? exact
      : nearestFreeCell({
        world,
        from: cell,
        terrain: exact?.terrain ?? world.cells()[0].terrain,
      })
    if (!target) {
      return null
    }
    const site: Site = {
      id: id(),
      kind: 'surfacing',
      type: 'dig',
      cell_id: target.id,
      coordinates: target.coordinates,
      tier: null,
      visits_left: null,
      owner_player_id: null,
      chain_id: null,
      chain_step: null,
      relic_code,
      world_event_id,
      spawned_at: at,
      expires_at,
      depleted_at: null,
    }
    await Factory.getRepository().site.create(site)
    Factory.afterCommit(() => Factory.getEventBus().emit(AppEvent.WorldSitesUpdated, {}))
    return site
  })
}

/** `RelicWorldPort.endSurfacing`: the site of the world event goes; pending events on it resolve « Le terrain a changé ». */
export async function endSurfacing({
  world_event_id,
  at,
}: {
  world_event_id: string
  at: number
}): Promise<void> {
  await runCommand('relic:end-surfacing', async () => {
    const repository = Factory.getRepository()
    const sites = (await repository.site.listAll()).filter(site => site.kind === 'surfacing' && site.world_event_id === world_event_id)
    for (const site of sites) {
      for (const event of await repository.site_event.listPendingBySite({ site_id: site.id })) {
        await resolveSiteEvent({
          site_event_id: event.id,
          choice_id: null,
          by: 'timeout',
          at,
          terrain_changed: true,
        })
      }
      await repository.site.delete(site.id)
    }
    if (sites.length > 0) {
      Factory.afterCommit(() => Factory.getEventBus().emit(AppEvent.WorldSitesUpdated, {}))
    }
  })
}
