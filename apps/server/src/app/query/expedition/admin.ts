import { Factory } from '#adapter/factory'
import type { AdminSitesDataResponse } from '@eoneom/api-client/src/endpoints/admin/sites'
import { publicSiteTarget } from '#app/command/site/target'
import { SiteService } from '#core/site/service'

/** `GET /admin/sites` (slice 049): every site with its owner, pending events and the target count. */
export async function listAdminSites(): Promise<AdminSitesDataResponse> {
  const repository = Factory.getRepository()
  const content = Factory.getExplorationContent()
  const sites = await repository.site.listAll()
  const owner_ids = [ ...new Set(sites.map(site => site.owner_player_id).filter((owner): owner is string => owner !== null)) ]
  const owners = owner_ids.length > 0 ? await repository.player.listByIds(owner_ids) : []
  const names = new Map(owners.map(owner => [
    owner.id,
    owner.name,
  ]))
  const pending = await Promise.all(sites.map(site => repository.site_event.listPendingBySite({ site_id: site.id })))
  return {
    sites: sites.map((site, index) => ({
      id: site.id,
      kind: site.kind,
      type: site.type,
      name: SiteService.displayName(site, content),
      coordinates: site.coordinates,
      tier: site.tier,
      visits_left: site.visits_left,
      owner_player_id: site.owner_player_id,
      owner_name: site.owner_player_id ? names.get(site.owner_player_id) ?? null : null,
      chain_id: site.chain_id,
      chain_step: site.chain_step,
      spawned_at: site.spawned_at,
      expires_at: site.expires_at,
      depleted_at: site.depleted_at,
      pending_events: pending[index].length,
    })),
    pending_events: await repository.site_event.countPending(),
    target_count: (await publicSiteTarget()).target,
  }
}
