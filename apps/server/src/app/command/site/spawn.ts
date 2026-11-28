import { Factory } from '#adapter/factory'
import { loadSiteWorld } from '#app/command/site/world'
import { runCommand } from '#command/run'
import { AppEvent } from '#core/events'
import {
  planPublicSpawns,
  type SpawnRegion,
} from '#core/site/placement'
import type { SiteTier } from '#core/site/constant/rules'
import type { SiteTypeCode } from '#core/site/constant/type'
import { SiteError } from '#core/site/error'
import { SiteService } from '#core/site/service'
import type { Site } from '#core/site/type'
import { id } from '#shared/identification'

/**
 * Creates public sites with the normal spawn rules (slice 049): used by the maintenance job, the boot fill, the admin
 * and slice 053's `spawn_sites` story effect (`region` around a point, whole world when omitted). Fewer sites when no
 * cell qualifies. `x` / `y` (admin) force the cell, still refused on a settlement or another site.
 */
export async function spawnSite({
  type,
  count,
  region,
  tier,
  coordinates,
  at,
}: {
  type?: SiteTypeCode
  count: number
  region?: SpawnRegion
  tier?: SiteTier
  coordinates?: { x: number, y: number }
  at: number
}): Promise<Site[]> {
  return runCommand('site:spawn', async () => {
    const repository = Factory.getRepository()
    const content = Factory.getExplorationContent()
    const types = content.source.site_types
    if (types.length === 0 || count <= 0) {
      return []
    }
    if (type && !content.site_types.has(type)) {
      throw new Error(SiteError.INVALID_TYPE)
    }
    const { world } = await loadSiteWorld({ at })
    const random = Factory.getRandomSource()

    let planned
    if (coordinates) {
      const cell = world.cellAt(coordinates)
      if (!cell || !world.isFree(coordinates)) {
        throw new Error(SiteError.CELL_HAS_SITE)
      }
      const chosen = type ?? types[random.int(0, types.length - 1)].code
      planned = [
        {
          type: chosen,
          cell,
          tier: tier ?? 1,
        },
      ]
    } else {
      planned = planPublicSpawns({
        world,
        types,
        count,
        random,
        region,
        only_type: type,
        tier,
      })
    }

    const created: Site[] = planned.map(spawn => ({
      id: id(),
      kind: 'public',
      type: spawn.type,
      cell_id: spawn.cell.id,
      coordinates: spawn.cell.coordinates,
      tier: spawn.tier,
      visits_left: content.site_types.get(spawn.type)?.visits ?? 3,
      owner_player_id: null,
      chain_id: null,
      chain_step: null,
      relic_code: null,
      world_event_id: null,
      spawned_at: at,
      expires_at: SiteService.publicExpiry(at),
      depleted_at: null,
    }))
    for (const site of created) {
      await repository.site.create(site)
    }
    if (created.length > 0) {
      Factory.afterCommit(() => Factory.getEventBus().emit(AppEvent.WorldSitesUpdated, {}))
    }
    return created
  })
}
