import { Factory } from '#adapter/factory'
import {
  availableRouteCarriers,
  destinationProblem,
  emitRouteUpdated,
  endpointWarehouses,
  pauseRoutes,
  recordRouteSkip,
  resolveRouteEndpoint,
  ROUTE_CHECK_REAL_INTERVAL_MS,
  routeIntervalMs,
} from '#app/command/route/shared'
import { createTroopMovement } from '#app/command/troop/movement/create'
import { AppService } from '#app/service'
import { runCommand } from '#command/run'
import { ROUTE_LOG_LIMIT } from '#core/route/constant'
import { RouteService } from '#core/route/service'
import type {
  ResourceRoute,
  RoutePauseReason,
  RouteSkipReason,
} from '#core/route/type'
import { MovementAction } from '#core/troop/constant/movement-action'
import { TroopError } from '#core/troop/error'
import type { Resource } from '#shared/resource'

/** What one check did with a route. */
type RouteCheckResult =
  | { kind: 'departed', movement_id: string }
  | { kind: 'skipped', reason: RouteSkipReason }
  | { kind: 'paused', reason: RoutePauseReason }
  | { kind: 'deleted' }
  /** Not active, rule not met, or the trip is under way: nothing to record. */
  | { kind: 'waiting' }

const WAITING: RouteCheckResult = { kind: 'waiting' }

const skip = async (route: ResourceRoute, reason: RouteSkipReason, at: number): Promise<RouteCheckResult> => {
  await recordRouteSkip({
    route,
    reason,
    at,
  })
  return {
    kind: 'skipped',
    reason,
  }
}

const pause = async (route: ResourceRoute, reason: RoutePauseReason): Promise<RouteCheckResult> => {
  await pauseRoutes({
    routes: [ route ],
    reason,
  })
  return {
    kind: 'paused',
    reason,
  }
}

/**
 * One route at one check (§2): endpoints still valid, trip under way (or lost), departure rule, carriers home and
 * idle, a free movement slot, something to carry; then a normal transport with every assigned carrier.
 */
export async function checkResourceRoute({
  route_id,
  at,
}: {
  route_id: string
  at: number
}): Promise<RouteCheckResult> {
  return runCommand('route:check', async () => {
    const repository = Factory.getRepository()
    const route = await repository.resource_route.findById(route_id)
    if (!route || route.state !== 'active') {
      return WAITING
    }

    // Origin captured, abandoned or destroyed: the route goes (§5).
    const origin = await resolveRouteEndpoint(route.origin)
    if (!origin || origin.owner_player_id !== route.player_id) {
      await repository.resource_route.delete(route.id)
      emitRouteUpdated({
        player_id: route.player_id,
        route_id: route.id,
        event: 'deleted',
      })
      return { kind: 'deleted' }
    }
    const destination = await resolveRouteEndpoint(route.destination)
    const problem = await destinationProblem({
      player_id: route.player_id,
      destination,
    })
    if (problem || !destination) {
      return pause(route, problem ?? 'destination_lost')
    }

    const interval_ms = routeIntervalMs(route.rule)
    const interval_due = route.rule.kind === 'interval' && RouteService.ruleHolds({
      rule: route.rule,
      at,
      last_departure_at: route.last_departure_at,
      interval_ms,
      origin_fill: null,
      destination_stock: null,
    })

    if (route.on_trip) {
      if (!await repository.resource_route.hasMovement(route.id)) {
        // The trip vanished without its carriers coming home: a convoy lost on the way (§5); its carriers are gone.
        await repository.resource_route.save({
          ...route,
          carriers: [],
          on_trip: false,
        })
        await pauseRoutes({
          routes: [ route ],
          reason: 'convoy_lost',
        })
        return {
          kind: 'paused',
          reason: 'convoy_lost',
        }
      }
      // A threshold route waits for its carriers before looking at its condition again.
      return interval_due ? skip(route, 'carriers_away', at) : WAITING
    }

    const origin_stock = await repository.resource_stock.getByCellId({ cell_id: origin.cell_id })
    const rule_holds = route.rule.kind === 'interval'
      ? interval_due
      : RouteService.ruleHolds({
        rule: route.rule,
        at,
        last_departure_at: route.last_departure_at,
        interval_ms,
        origin_fill: route.rule.kind === 'origin_fill'
          ? RouteService.originFillPercent({
            stock: origin_stock,
            capacity: await endpointWarehouses(origin),
          })
          : null,
        destination_stock: route.rule.kind === 'destination_below'
          ? await repository.resource_stock.getByCellId({ cell_id: destination.cell_id })
          : null,
      })
    if (!rule_holds) {
      return WAITING
    }

    // Carriers home and idle: not while the origin is being attacked, nor while it is occupied (slice 070).
    if (await repository.resource_route.hasBattleInProgress(origin.cell_id) || await Factory.getOccupationPort().openOnCell(origin.cell_id)) {
      return skip(route, 'carriers_away', at)
    }
    // Carriers lost in battle leave the route; none left pauses it (§3).
    const available = await availableRouteCarriers({
      player_id: route.player_id,
      cell_id: origin.cell_id,
      except_route_id: route.id,
    })
    const reconciled = RouteService.reconcileCarriers({
      assigned: route.carriers,
      available,
    })
    let carriers = route.carriers
    if (reconciled.changed) {
      carriers = reconciled.carriers
      await repository.resource_route.save({
        ...route,
        carriers,
      })
      if (carriers.length === 0) {
        return pause(route, 'no_carriers')
      }
    }

    const capacity = await AppService.getMovementCapacity({ player_id: route.player_id })
    if (capacity.used >= capacity.limit) {
      return skip(route, 'no_slot', at)
    }

    const {
      send, skip: nothing 
    } = RouteService.computeSend({
      cargo: route.cargo,
      stock: origin_stock,
    })
    if (nothing) {
      return skip(route, nothing, at)
    }
    const logistics = await AppService.getLogisticsModifier({ player_id: route.player_id })
    const resources: Resource = RouteService.fitToCapacity({
      send,
      capacity: RouteService.capacityOf({
        carriers,
        carrier_capacity_multiplier: logistics.transport_capacity,
      }),
    })

    let movement_id: string
    try {
      const created = await createTroopMovement({
        player_id: route.player_id,
        origin: origin.coordinates,
        destination: destination.coordinates,
        action: MovementAction.TRANSPORT,
        move_troops: carriers,
        resources,
        route_id: route.id,
      })
      movement_id = created.movement_id
    } catch (err) {
      const message = err instanceof Error ? err.message : ''
      if (message === TroopError.MOVEMENT_LIMIT_REACHED) {
        return skip(route, 'no_slot', at)
      }
      if (message === TroopError.NOT_ENOUGH_TROOPS) {
        return skip(route, 'carriers_away', at)
      }
      throw err
    }

    await repository.resource_route.save({
      ...route,
      carriers,
      last_departure_at: at,
      on_trip: true,
    })
    await repository.resource_route.addTrip({
      route_id: route.id,
      at,
      detail: {
        movement_id,
        sent: resources,
        delivered: null,
        outcome: null,
        arrived_at: null,
      },
      keep: ROUTE_LOG_LIMIT,
    })
    emitRouteUpdated({
      player_id: route.player_id,
      route_id: route.id,
      event: 'departed',
    })
    return {
      kind: 'departed',
      movement_id,
    }
  }, { pulse: true })
}

/** Every active route, each in its own transaction: one failing route never blocks the others. */
async function checkResourceRoutes({ at }: { at: number }): Promise<void> {
  const logger = Factory.getLogger('app:command:route:check')
  const routes = await Factory.getRepository().resource_route.listActive()
  for (const route of routes) {
    try {
      await checkResourceRoute({
        route_id: route.id,
        at,
      })
    } catch (err) {
      logger.error('route check failed', {
        route_id: route.id,
        err,
      })
    }
  }
}

/** Job `route.check` (every 5 game minutes): the departures, then the next check. */
export async function runRouteCheck({ at }: { at: number }): Promise<void> {
  try {
    await checkResourceRoutes({ at })
  } catch (err) {
    Factory.getLogger('app:command:route:check').error('route check failed', { err })
  } finally {
    await Factory.getJobQueue().scheduleRouteCheck({ execute_at: at + ROUTE_CHECK_REAL_INTERVAL_MS })
  }
}
