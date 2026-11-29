import { Factory } from '#adapter/factory'
import { pauseRoutes } from '#app/command/route/shared'
import { runCommand } from '#command/run'
import { RouteError } from '#core/route/error'
import { isId } from '#shared/identification'

/** At most this many refused players (one per alliance member is enough). */
const ROUTE_REFUSALS_MAX = 200

/**
 * `PUT /alliance/route-refusals` (slice 061 §4): the players whose resource routes the viewer refuses (off by
 * default). Their routes toward the viewer's cities pause (« Refusée par le destinataire »).
 */
export async function setRouteRefusals({
  player_id,
  refused_player_ids,
}: {
  player_id: string
  refused_player_ids: unknown
}): Promise<string[]> {
  if (!Array.isArray(refused_player_ids) || refused_player_ids.length > ROUTE_REFUSALS_MAX
    || refused_player_ids.some(value => typeof value !== 'string' || !isId(value) || value === player_id)) {
    throw new Error(RouteError.INVALID_REFUSALS)
  }
  const ids = [ ...new Set(refused_player_ids as string[]) ]
  return runCommand('alliance:route-refusals', async () => {
    const repository = Factory.getRepository()
    const players = await repository.player.listByIds(ids)
    if (players.length !== ids.length) {
      throw new Error(RouteError.INVALID_REFUSALS)
    }
    await repository.resource_route.setRefusals({
      player_id,
      refused_player_ids: ids,
    })
    await pauseRoutes({
      routes: await repository.resource_route.listToCityOwners({
        player_ids: ids,
        owner_ids: [ player_id ],
      }),
      reason: 'refused',
    })
    return repository.resource_route.listRefusals(player_id)
  })
}
