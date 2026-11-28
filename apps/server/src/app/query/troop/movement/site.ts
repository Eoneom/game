import { Factory } from '#adapter/factory'
import type { SiteEventRecord } from '#core/expedition/record'
import type { SiteKind } from '#core/site/constant/type'
import { SiteService } from '#core/site/service'
import type { MovementEntity } from '#core/troop/movement/entity'

export interface MovementSiteInfo {
  site: { id: string, name: string, kind: SiteKind } | null
  site_event: { id: string, status: SiteEventRecord['status'], expires_at: number } | null
  /** Arrival time of a waiting expedition (it has no finish job any more). */
  arrived_at: number | null
}

/** Expedition fields of the player's movements (slice 049): the target site and the pending site event. */
export async function describeMovementSites({
  player_id,
  movements,
}: {
  player_id: string
  movements: MovementEntity[]
}): Promise<Map<string, MovementSiteInfo>> {
  const result = new Map<string, MovementSiteInfo>()
  if (!movements.some(movement => movement.site_id || movement.site_event_id)) {
    return result
  }
  const repository = Factory.getRepository()
  const content = Factory.getExplorationContent()
  const pending = await repository.site_event.listPendingByPlayer({ player_id })
  const pending_by_movement = new Map(pending.filter(event => event.movement_id).map(event => [
    event.movement_id as string,
    event,
  ]))
  for (const movement of movements) {
    if (!movement.site_id && !movement.site_event_id) {
      continue
    }
    const event = pending_by_movement.get(movement.id)
    const site = movement.site_id ? await repository.site.getById(movement.site_id) : null
    const name = site ? SiteService.displayName(site, content) : event?.site.name
    result.set(movement.id, {
      site: movement.site_id && name
        ? {
          id: movement.site_id,
          name,
          kind: site?.kind ?? event?.site.kind ?? 'public',
        }
        : null,
      site_event: event
        ? {
          id: event.id,
          status: event.status,
          expires_at: event.expires_at,
        }
        : null,
      arrived_at: event?.created_at ?? null,
    })
  }
  return result
}
