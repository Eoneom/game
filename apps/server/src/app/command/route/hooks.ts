import { Factory } from '#adapter/factory'
import {
  availableRouteCarriers,
  emitRouteUpdated,
  pauseRoutes,
} from '#app/command/route/shared'
import { ReportEntity } from '#core/communication/report/entity'
import { ReportType } from '#core/communication/value/report-type'
import { AppEvent } from '#core/events'
import { RouteService } from '#core/route/service'
import type {
  RouteAmounts,
  RouteEndpoint,
  RouteTripOutcome,
} from '#core/route/type'
import type { MovementEntity } from '#core/troop/movement/entity'
import type { TroopCode } from '#core/troop/constant/code'
import type { TroopCount } from '#core/troop/type'
import { id } from '#shared/identification'

/**
 * A route trip reached its destination (§2, §4): the history records what was delivered, a refused or lost
 * destination pauses the route, and an ally who received cargo gets a `delivery` report and `route:delivered`.
 */
export async function onRouteTripArrived({
  movement,
  outcome,
  deposited,
  ally_player_id,
  arrived_at,
}: {
  movement: MovementEntity
  outcome: RouteTripOutcome
  deposited: RouteAmounts
  ally_player_id: string | null
  arrived_at: number
}): Promise<void> {
  if (!movement.route_id) {
    return
  }
  const repository = Factory.getRepository()
  const route = await repository.resource_route.findById(movement.route_id)
  if (!route) {
    return
  }
  await repository.resource_route.completeTrip({
    route_id: route.id,
    movement_id: movement.id,
    detail: {
      delivered: deposited,
      outcome,
      arrived_at,
    },
  })
  if (outcome !== 'delivered') {
    await pauseRoutes({
      routes: [ route ],
      reason: outcome,
    })
  }

  const total = deposited.plastic + deposited.mushroom + deposited.plasma + deposited.water
  if (ally_player_id && total > 0) {
    const report = ReportEntity.create({
      id: id(),
      type: ReportType.DELIVERY,
      was_read: false,
      troops: [],
      player_id: ally_player_id,
      recorded_at: arrived_at,
      origin: movement.origin,
      destination: movement.destination,
      resources: deposited,
    })
    await repository.report.create(report)
    await repository.resource_route.createDeliveryMetadata({
      report_id: report.id,
      sender_player_id: route.player_id,
      route_name: route.name,
    })
    const [
      sender,
      [ tag ],
    ] = await Promise.all([
      repository.player.get(route.player_id),
      repository.alliance.listTagsByPlayerIds([ route.player_id ]),
    ])
    Factory.afterCommit(() => Factory.getEventBus().emit(AppEvent.RouteDelivered, {
      player_id: ally_player_id,
      report_id: report.id,
      sender_player_id: route.player_id,
      sender_name: sender.name,
      sender_tag: tag?.tag ?? null,
      resources: deposited,
    }))
  }

  emitRouteUpdated({
    player_id: route.player_id,
    route_id: route.id,
    event: 'arrived',
  })
}

/** The carriers of a route trip are home: the route may leave again (§2). */
export async function onRouteTripHome({ movement }: { movement: MovementEntity }): Promise<void> {
  if (!movement.route_id) {
    return
  }
  const repository = Factory.getRepository()
  const route = await repository.resource_route.findById(movement.route_id)
  if (!route || !route.on_trip) {
    return
  }
  await repository.resource_route.save({
    ...route,
    on_trip: false,
  })
  emitRouteUpdated({
    player_id: route.player_id,
    route_id: route.id,
    event: 'home',
  })
}

/**
 * After a battle on `cell_id` (§3, §5). A captured city or outpost: the defender's routes leaving it are deleted
 * (their carriers follow the usual rules of the lost settlement) and every route toward it pauses. Otherwise the
 * defender's carriers that died defending leave their routes, route after route; a route left without carriers
 * pauses (« Plus de transporteurs »).
 */
export async function onRouteSettlementBattle({
  cell_id,
  defender_player_id,
  captured,
}: {
  cell_id: string
  defender_player_id: string
  captured: RouteEndpoint | null
}): Promise<void> {
  const repository = Factory.getRepository()
  if (captured) {
    const leaving = (await repository.resource_route.listByOrigin(captured))
      .filter(route => route.player_id === defender_player_id)
    for (const route of leaving) {
      await repository.resource_route.delete(route.id)
      emitRouteUpdated({
        player_id: route.player_id,
        route_id: route.id,
        event: 'deleted',
      })
    }
    await pauseRoutes({
      routes: await repository.resource_route.listByDestination(captured),
      reason: 'destination_lost',
    })
    return
  }

  const routes = await repository.resource_route.listLeavingCell({
    cell_id,
    player_id: defender_player_id,
  })
  for (const route of routes) {
    if (route.on_trip) {
      continue
    }
    const available = await availableRouteCarriers({
      player_id: defender_player_id,
      cell_id,
      except_route_id: route.id,
    })
    const {
      carriers, changed 
    } = RouteService.reconcileCarriers({
      assigned: route.carriers,
      available,
    })
    if (!changed) {
      continue
    }
    await repository.resource_route.save({
      ...route,
      carriers,
    })
    if (carriers.length === 0) {
      await pauseRoutes({
        routes: [ route ],
        reason: 'no_carriers',
      })
    } else {
      emitRouteUpdated({
        player_id: route.player_id,
        route_id: route.id,
        event: 'updated',
      })
    }
  }
}

/** Leave, kick or dissolve (033): routes between the departed players and the others pause (« Plus allié »). */
export async function onRouteAllianceSplit({
  departed_ids,
  remaining_ids,
}: {
  departed_ids: string[]
  remaining_ids: string[]
}): Promise<void> {
  const repository = Factory.getRepository()
  const [
    outgoing,
    incoming,
  ] = await Promise.all([
    repository.resource_route.listToCityOwners({
      player_ids: departed_ids,
      owner_ids: remaining_ids,
    }),
    repository.resource_route.listToCityOwners({
      player_ids: remaining_ids,
      owner_ids: departed_ids,
    }),
  ])
  const routes = [
    ...new Map([
      ...outgoing,
      ...incoming,
    ].map(route => [
      route.id,
      route,
    ])).values() 
  ]
  await pauseRoutes({
    routes,
    reason: 'not_ally',
  })
}

/** A settled outpost is now a city on the same cell (006): its routes follow it. */
export async function onRouteOutpostSettled({
  outpost_id,
  city_id,
}: {
  outpost_id: string
  city_id: string
}): Promise<void> {
  await Factory.getRepository().resource_route.repointEndpoint({
    from: {
      kind: 'outpost',
      id: outpost_id,
    },
    to: {
      kind: 'city',
      id: city_id,
    },
  })
}

/** The route's carriers minus `removed`, per code. */
const withoutCarriers = (assigned: { code: TroopCode, count: number }[], removed: TroopCount[]): { code: TroopCode, count: number }[] => assigned
  .map(carrier => ({
    code: carrier.code,
    count: carrier.count - (removed.find(entry => entry.code === carrier.code)?.count ?? 0),
  }))
  .filter(carrier => carrier.count > 0)

/**
 * Slice 068 §3.1: a route trip (or its carriers' return) halted or redirected by its owner leaves its route: its
 * carriers leave the assignment, `on_trip` is cleared (the 061 check never reads it as « Convoi perdu »), and an
 * outbound trip pauses the route (« Convoi détourné »); a route left with no carrier pauses (« Plus de transporteurs »).
 */
export async function onRouteTripDiverted({
  movement,
  carriers,
}: {
  movement: MovementEntity
  carriers: TroopCount[]
}): Promise<void> {
  if (!movement.route_id) {
    return
  }
  const repository = Factory.getRepository()
  const route = await repository.resource_route.findById(movement.route_id)
  if (!route) {
    return
  }
  const left = withoutCarriers(route.carriers, carriers)
  await repository.resource_route.save({
    ...route,
    carriers: left,
    on_trip: false,
  })
  if (left.length === 0) {
    await pauseRoutes({
      routes: [ route ],
      reason: 'no_carriers',
    })
  } else if (!movement.is_return) {
    await pauseRoutes({
      routes: [ route ],
      reason: 'convoy_diverted',
    })
  } else {
    emitRouteUpdated({
      player_id: route.player_id,
      route_id: route.id,
      event: 'updated',
    })
  }
}

/**
 * Slice 068 §8.4: carriers of a route trip lost in a field battle leave the route at once; a trip wiped out pauses the
 * route with `convoy_lost` (its battle report tells the story).
 */
export async function onRouteTripLosses({
  movement,
  lost,
  wiped,
}: {
  movement: MovementEntity
  lost: TroopCount[]
  wiped: boolean
}): Promise<void> {
  if (!movement.route_id) {
    return
  }
  const repository = Factory.getRepository()
  const route = await repository.resource_route.findById(movement.route_id)
  if (!route) {
    return
  }
  const left = withoutCarriers(route.carriers, lost)
  await repository.resource_route.save({
    ...route,
    carriers: wiped ? [] : left,
    on_trip: wiped ? false : route.on_trip,
  })
  if (wiped) {
    await pauseRoutes({
      routes: [ route ],
      reason: 'convoy_lost',
    })
  } else if (left.length === 0) {
    await pauseRoutes({
      routes: [ route ],
      reason: 'no_carriers',
    })
  } else {
    emitRouteUpdated({
      player_id: route.player_id,
      route_id: route.id,
      event: 'updated',
    })
  }
}
