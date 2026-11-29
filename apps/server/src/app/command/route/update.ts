import { Factory } from '#adapter/factory'
import {
  emitRouteUpdated,
  getOwnRouteOrThrow,
  type RouteDefinitionInput,
  validateRouteDefinition,
} from '#app/command/route/shared'
import { runCommand } from '#command/run'
import type { ResourceRoute } from '#core/route/type'

/**
 * `PUT /route/:id` (§1, §3): same checks as a creation. Unassigned carriers are free at once when home; while the
 * route's carriers travel they come back free. The state, the last departure and the trip under way are kept.
 */
export async function updateResourceRoute({
  player_id,
  route_id,
  input,
}: {
  player_id: string
  route_id: string
  input: RouteDefinitionInput
}): Promise<ResourceRoute> {
  return runCommand('route:update', async () => {
    const route = await getOwnRouteOrThrow({
      player_id,
      route_id,
    })
    const definition = await validateRouteDefinition({
      player_id,
      input,
      route,
    })
    const updated: ResourceRoute = {
      ...route,
      name: definition.name,
      origin: definition.origin.endpoint,
      destination: definition.destination.endpoint,
      carriers: definition.carriers,
      cargo: definition.cargo,
      rule: definition.rule,
    }
    await Factory.getRepository().resource_route.save(updated)
    emitRouteUpdated({
      player_id,
      route_id,
      event: 'updated',
    })
    return updated
  })
}
