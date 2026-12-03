import { Factory } from '#adapter/factory'
import { GenericQuery } from '#query/generic'
import {
  isKnownTo,
  type ViewerKnowledge,
} from '#app/port/fog'
import type { WorldSite } from '@eoneom/api-client/src/endpoints/world/sites'
import { SiteService } from '#core/site/service'
import type { Site } from '#core/site/type'
import { now } from '#shared/time'

interface SiteBounds {
  min_x: number
  max_x: number
  min_y: number
  max_y: number
}

/**
 * Sites visible to the viewer (slice 049): every active public and surfacing site, plus the viewer's private ones,
 * with the viewer's visits and own expeditions. `bounds` limits them to a rectangle (`GET /world/cells`). Public sites
 * show on known cells only (slice 064); surfacing and own private sites everywhere.
 */
export async function listVisibleWorldSites({
  player_id,
  bounds,
  at = now(),
  viewer,
}: {
  player_id: string
  bounds?: SiteBounds
  at?: number
  /** Already loaded by the caller. */
  viewer?: ViewerKnowledge
}): Promise<WorldSite[]> {
  const repository = Factory.getRepository()
  const knowledge = viewer ?? await Factory.getFogPort().viewer(player_id)
  const content = Factory.getExplorationContent()
  const visible = (await repository.site.listVisible({
    player_id,
    at,
  })).filter(site => SiteService.isVisibleTo(site, player_id, at)
    && (site.kind !== 'public' || isKnownTo(knowledge, site.coordinates))
    && (!bounds || (site.coordinates.x >= bounds.min_x && site.coordinates.x <= bounds.max_x
      && site.coordinates.y >= bounds.min_y && site.coordinates.y <= bounds.max_y)))
  if (visible.length === 0) {
    return []
  }
  const [
    visited,
    movements,
    pending,
  ] = await Promise.all([
    repository.site.listVisitedSiteIds({
      player_id,
      site_ids: visible.filter(site => site.kind === 'public').map(site => site.id),
    }),
    repository.movement.list({ player_id }),
    repository.site_event.listPendingByPlayer({ player_id }),
  ])
  const visited_ids = new Set(visited)
  const expedition_site_ids = new Set(movements.map(movement => movement.site_id).filter(Boolean))
  const pending_by_site = new Map(pending.filter(event => event.site_id).map(event => [
    event.site_id as string,
    event.id,
  ]))
  return visible.map(site => toWorldSite({
    site,
    visited_by_me: visited_ids.has(site.id),
    has_my_expedition: expedition_site_ids.has(site.id),
    pending_site_event_id: pending_by_site.get(site.id) ?? null,
    content,
  }))
}

const toWorldSite = ({
  site,
  visited_by_me,
  has_my_expedition,
  pending_site_event_id,
  content,
}: {
  site: Site
  visited_by_me: boolean
  has_my_expedition: boolean
  pending_site_event_id: string | null
  content: ReturnType<typeof Factory.getExplorationContent>
}): WorldSite => {
  const chain = site.chain_id ? content.chains.get(site.chain_id) : undefined
  const is_private = site.kind === 'trace' || site.kind === 'dig'
  return {
    id: site.id,
    kind: site.kind,
    type: site.kind === 'surfacing' ? 'dig' : site.type,
    name: SiteService.displayName(site, content),
    description: site.kind === 'public' ? content.site_types.get(site.type as never)?.description ?? '' : '',
    coordinates: site.coordinates,
    tier: site.kind === 'public' ? site.tier : null,
    visits_left: site.kind === 'public' ? site.visits_left : null,
    visited_by_me,
    expires_at: site.kind === 'public' ? site.expires_at : null,
    chain: is_private && site.chain_id
      ? {
        id: site.chain_id,
        title: chain?.title ?? site.chain_id,
        step: site.chain_step ?? 0,
      }
      : null,
    relic: site.kind === 'surfacing' && site.relic_code
      ? {
        code: site.relic_code,
        name: [ ...content.chains.values() ].find(candidate => candidate.relic === site.relic_code)?.title ?? site.relic_code,
      }
      : null,
    has_my_expedition,
    pending_site_event_id,
  }
}

interface WorldSitesQueryRequest {
  player_id: string
}

/** `GET /world/sites` (slice 049). */
export class WorldSitesQuery extends GenericQuery<WorldSitesQueryRequest, { sites: WorldSite[] }> {
  constructor() {
    super({ name: 'world:sites:get' })
  }

  protected async get({ player_id }: WorldSitesQueryRequest): Promise<{ sites: WorldSite[] }> {
    return { sites: await listVisibleWorldSites({ player_id }) }
  }
}
