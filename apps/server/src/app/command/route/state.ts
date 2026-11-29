import { Factory } from '#adapter/factory'
import {
  emitRouteUpdated,
  getOwnRouteOrThrow,
  validateRouteDefinition,
} from '#app/command/route/shared'
import { runCommand } from '#command/run'
import type { ResourceRoute } from '#core/route/type'

/** `POST /route/:id/pause`: paused by the player; a trip under way finishes normally. */
export async function pauseResourceRoute({
  player_id,
  route_id,
}: {
  player_id: string
  route_id: string
}): Promise<ResourceRoute> {
  return runCommand('route:pause', async () => {
    const route = await getOwnRouteOrThrow({
      player_id,
      route_id,
    })
    if (route.state === 'paused') {
      return route
    }
    const paused: ResourceRoute = {
      ...route,
      state: 'paused',
      pause_reason: 'player',
    }
    await Factory.getRepository().resource_route.save(paused)
    emitRouteUpdated({
      player_id,
      route_id,
      event: 'paused',
      pause_reason: 'player',
    })
    return paused
  })
}

/** `POST /route/:id/resume` (§5): the definition is checked again (carriers, alliance, endpoints, refusal). */
export async function resumeResourceRoute({
  player_id,
  route_id,
}: {
  player_id: string
  route_id: string
}): Promise<ResourceRoute> {
  return runCommand('route:resume', async () => {
    const route = await getOwnRouteOrThrow({
      player_id,
      route_id,
    })
    if (route.state === 'active') {
      return route
    }
    await validateRouteDefinition({
      player_id,
      input: {
        name: route.name,
        origin: route.origin,
        destination: route.destination,
        carriers: route.carriers,
        cargo: route.cargo,
        rule: route.rule,
      },
      route,
    })
    const resumed: ResourceRoute = {
      ...route,
      state: 'active',
      pause_reason: null,
    }
    await Factory.getRepository().resource_route.save(resumed)
    emitRouteUpdated({
      player_id,
      route_id,
      event: 'resumed',
    })
    return resumed
  })
}

/** `DELETE /route/:id` (§3): carriers are free at once when home, on return otherwise; a trip under way finishes. */
export async function deleteResourceRoute({
  player_id,
  route_id,
}: {
  player_id: string
  route_id: string
}): Promise<void> {
  return runCommand('route:delete', async () => {
    await getOwnRouteOrThrow({
      player_id,
      route_id,
    })
    await Factory.getRepository().resource_route.delete(route_id)
    emitRouteUpdated({
      player_id,
      route_id,
      event: 'deleted',
    })
  })
}
