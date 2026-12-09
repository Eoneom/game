import { Factory } from '#app/factory'
import {
  evaluateClearingTarget,
  listClearingCandidates,
  loadClearingContext,
} from '#app/query/world-event/clearing-targets'
import { WorldEventError } from '#core/world-event/error'
import type { ClearingOptionsView } from '#core/world-event/view'

/**
 * `GET /world-event/:world_event_id/clearing-options?city_id=` (slice 076): the own and allied cities and permanent
 * outposts within range of `city_id` whose Seat the cloud covers at some point of the event, each with its window,
 * cost, the Trouée's end if launched now and the reason it is not available now. `world-event:clearing-locked`
 * without Météorologie.
 */
export async function getClearingOptions({
  player_id,
  world_event_id,
  city_id,
  at,
}: {
  player_id: string
  world_event_id: string
  city_id: string
  at: number
}): Promise<ClearingOptionsView> {
  const repository = Factory.getRepository()
  const event = await repository.world_event.getById(world_event_id)
  if (!event || event.status === 'scheduled') {
    throw new Error(WorldEventError.NOT_FOUND)
  }
  const context = await loadClearingContext({
    event,
    player_id,
    city_id,
    at,
  })
  const candidates = await listClearingCandidates(context)
  const evaluated = await Promise.all(candidates.map(candidate => evaluateClearingTarget(context, candidate, at)))
  const listed = evaluated.filter(target => target.window !== null)
  const owners = [ ...new Set(listed.map(target => target.owner_id)) ]
  const players = owners.length > 0 ? await repository.player.listByIds(owners) : []
  return {
    radius: context.radius,
    max_duration_ms: context.max_duration_ms,
    remaining: context.remaining,
    targets: listed
      .map(target => ({
        kind: target.kind,
        id: target.id,
        name: target.name,
        coordinates: target.coordinates,
        owner_name: players.find(player => player.id === target.owner_id)?.name ?? '',
        relation: target.owner_id === player_id ? 'mine' as const : 'ally' as const,
        window: target.window,
        ends_at: target.ends_at,
        cost: target.cost,
        available: target.reason === null,
        reason: target.reason,
      }))
      // The launching city first, then own places, then by window start.
      .sort((a, b) => Number(b.id === city_id) - Number(a.id === city_id)
        || Number(b.relation === 'mine') - Number(a.relation === 'mine')
        || (a.window?.from ?? 0) - (b.window?.from ?? 0)),
  }
}
