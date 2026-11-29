import { Factory } from '#adapter/factory'
import {
  emitRouteUpdated,
  type RouteDefinitionInput,
  validateRouteDefinition,
} from '#app/command/route/shared'
import { runCommand } from '#command/run'
import type { ResourceRoute } from '#core/route/type'
import { id } from '#shared/identification'
import { now } from '#shared/time'

/** `POST /route` (slice 061 §1): a new active route; its first trip leaves at the next check. */
export async function createResourceRoute({
  player_id,
  input,
}: {
  player_id: string
  input: RouteDefinitionInput
}): Promise<ResourceRoute> {
  return runCommand('route:create', async () => {
    const definition = await validateRouteDefinition({
      player_id,
      input,
      route: null,
    })
    const route: ResourceRoute = {
      id: id(),
      player_id,
      name: definition.name,
      origin: definition.origin.endpoint,
      destination: definition.destination.endpoint,
      carriers: definition.carriers,
      cargo: definition.cargo,
      rule: definition.rule,
      state: 'active',
      pause_reason: null,
      last_departure_at: null,
      on_trip: false,
      created_at: now(),
    }
    await Factory.getRepository().resource_route.create(route)
    emitRouteUpdated({
      player_id,
      route_id: route.id,
      event: 'created',
    })
    return route
  })
}
