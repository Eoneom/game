import { Factory } from '#adapter/factory'
import {
  type ResolvedRouteEndpoint,
  resolveRouteEndpoint,
  routeIntervalMs,
} from '#app/command/route/shared'
import { AppService } from '#app/service'
import { ROUTE_LOG_LIMIT } from '#core/route/constant'
import { RouteService } from '#core/route/service'
import type {
  ResourceRoute,
  RouteLogEntry,
} from '#core/route/type'
import type {
  RouteEndpointItem,
  RouteHistoryItem,
  RouteItem,
} from '@eoneom/api-client/src/endpoints/route/shared'

const toHistoryItem = (entry: RouteLogEntry): RouteHistoryItem => entry.kind === 'trip'
  ? {
    id: entry.id,
    kind: 'trip',
    at: entry.at,
    movement_id: entry.detail.movement_id,
    sent: entry.detail.sent,
    delivered: entry.detail.delivered ?? null,
    outcome: entry.detail.outcome ?? null,
    arrived_at: entry.detail.arrived_at ?? null,
  }
  : {
    id: entry.id,
    kind: 'skip',
    at: entry.at,
    reason: entry.detail.reason,
    count: entry.detail.count,
  }

/** When an interval route leaves next: due now (the next check) or `interval` after its last departure. */
const nextDeparture = ({
  route,
  next_check_at,
}: {
  route: ResourceRoute
  next_check_at: number | null
}): number | null => {
  if (route.state !== 'active' || route.rule.kind !== 'interval') {
    return null
  }
  const due_at = RouteService.intervalDueAt({
    last_departure_at: route.last_departure_at,
    interval_ms: routeIntervalMs(route.rule),
  })
  if (due_at === null) {
    return next_check_at
  }
  return next_check_at !== null && next_check_at > due_at ? next_check_at : due_at
}

/** `GET /route` (slice 061 §6): the player's routes, their state, next departure and last 20 trips and skips. */
export async function listResourceRoutes({ player_id }: { player_id: string }): Promise<RouteItem[]> {
  const repository = Factory.getRepository()
  const routes = await repository.resource_route.listByPlayer(player_id)
  if (routes.length === 0) {
    return []
  }
  const [
    logs,
    logistics,
    next_check_at,
  ] = await Promise.all([
    repository.resource_route.listLog({
      route_ids: routes.map(route => route.id),
      limit: ROUTE_LOG_LIMIT,
    }),
    AppService.getLogisticsModifier({ player_id }),
    Factory.getJobQueue().getPendingRouteCheck().catch(() => null),
  ])

  const endpoints = new Map<string, ResolvedRouteEndpoint | null>()
  for (const endpoint of routes.flatMap(route => [
    route.origin,
    route.destination,
  ])) {
    const key = `${endpoint.kind}:${endpoint.id}`
    if (!endpoints.has(key)) {
      endpoints.set(key, await resolveRouteEndpoint(endpoint))
    }
  }
  const other_owner_ids = [
    ...new Set([ ...endpoints.values() ]
      .filter((endpoint): endpoint is ResolvedRouteEndpoint => endpoint !== null && endpoint.owner_player_id !== player_id)
      .map(endpoint => endpoint.owner_player_id)) 
  ]
  const [
    owners,
    tags,
  ] = await Promise.all([
    repository.player.listByIds(other_owner_ids),
    repository.alliance.listTagsByPlayerIds(other_owner_ids),
  ])

  const toEndpointItem = (endpoint: ResourceRoute['origin']): RouteEndpointItem => {
    const resolved = endpoints.get(`${endpoint.kind}:${endpoint.id}`) ?? null
    const owner = resolved && resolved.owner_player_id !== player_id
      ? owners.find(player => player.id === resolved.owner_player_id) ?? null
      : null
    return {
      kind: endpoint.kind,
      id: endpoint.id,
      label: resolved?.label ?? null,
      coordinates: resolved?.coordinates ?? null,
      owner: owner
        ? {
          player_id: owner.id,
          name: owner.name,
          tag: tags.find(tag => tag.player_id === owner.id)?.tag ?? null,
        }
        : null,
    }
  }

  return routes.map(route => ({
    id: route.id,
    name: route.name,
    origin: toEndpointItem(route.origin),
    destination: toEndpointItem(route.destination),
    carriers: route.carriers,
    capacity: RouteService.capacityOf({
      carriers: route.carriers,
      carrier_capacity_multiplier: logistics.transport_capacity,
    }),
    cargo: route.cargo,
    rule: route.rule,
    state: route.state,
    pause_reason: route.pause_reason,
    last_departure_at: route.last_departure_at,
    on_trip: route.on_trip,
    next_departure_at: nextDeparture({
      route,
      next_check_at,
    }),
    next_check_at,
    history: logs.filter(entry => entry.route_id === route.id).map(toHistoryItem),
  }))
}
