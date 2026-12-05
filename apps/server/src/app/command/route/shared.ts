import { Factory } from '#adapter/factory'
import { OccupationError } from '#core/occupation/error'
import { AppService } from '#app/service'
import { ProductionService } from '#app/service/production'
import { CityError } from '#core/city/error'
import { AppEvent } from '#core/events'
import { ExchangeService } from '#core/exchange/service'
import { OutpostType } from '#core/outpost/constant/type'
import { OutpostError } from '#core/outpost/error'
import {
  ROUTE_CHECK_INTERVAL_MS,
  ROUTE_LOG_LIMIT,
} from '#core/route/constant'
import { RouteError } from '#core/route/error'
import {
  type RouteDestinationRelation,
  RouteService,
} from '#core/route/service'
import type {
  ResourceRoute,
  RouteCargo,
  RouteCarrier,
  RouteEndpoint,
  RoutePauseReason,
  RouteRule,
  RouteSkipReason,
} from '#core/route/type'
import type { TroopCount } from '#core/troop/type'
import type { Coordinates } from '#core/world/value/coordinates'
import { scaleGameDurationMs } from '#shared/game-time-scale'
import type { WarehouseCapacity } from '#shared/resource'

/** Real time between two `route.check` jobs: 5 game minutes, at least every 5 s under `GAME_TIME_SCALE`. */
export const ROUTE_CHECK_REAL_INTERVAL_MS = Math.max(5_000, scaleGameDurationMs(ROUTE_CHECK_INTERVAL_MS))

/** Real interval of an interval rule (game time divided by `GAME_TIME_SCALE`). */
export const routeIntervalMs = (rule: RouteRule): number => rule.kind === 'interval' ? scaleGameDurationMs(rule.every_ms) : 0

/** A city or outpost a route names, with its owner and place. */
export interface ResolvedRouteEndpoint {
  endpoint: RouteEndpoint
  owner_player_id: string
  cell_id: string
  coordinates: Coordinates
  /** City name, « Avant-poste » for an outpost. */
  label: string
  permanent: boolean
}

/** What a create or edit request carries (validated by `RouteService`). */
export interface RouteDefinitionInput {
  name?: unknown
  origin: unknown
  destination: unknown
  carriers: unknown
  cargo: unknown
  rule: unknown
}

interface RouteDefinition {
  name: string
  origin: ResolvedRouteEndpoint
  destination: ResolvedRouteEndpoint
  relation: RouteDestinationRelation
  carriers: RouteCarrier[]
  cargo: RouteCargo
  rule: RouteRule
}

const isEndpoint = (value: unknown): value is RouteEndpoint => typeof value === 'object' && value !== null
  && ((value as RouteEndpoint).kind === 'city' || (value as RouteEndpoint).kind === 'outpost')
  && typeof (value as RouteEndpoint).id === 'string'
  && /^[0-9a-f-]{36}$/i.test((value as RouteEndpoint).id)

const swallowNotFound = async <T>(load: () => Promise<T>): Promise<T | null> => {
  try {
    return await load()
  } catch (err) {
    if (err instanceof Error && (err.message === CityError.NOT_FOUND || err.message === OutpostError.NOT_FOUND)) {
      return null
    }
    throw err
  }
}

/** The city or outpost, `null` when it is gone. */
export async function resolveRouteEndpoint(endpoint: RouteEndpoint): Promise<ResolvedRouteEndpoint | null> {
  const repository = Factory.getRepository()
  if (endpoint.kind === 'city') {
    const city = await swallowNotFound(() => repository.city.get(endpoint.id))
    if (!city) {
      return null
    }
    const cell = await repository.cell.getById(city.cell_id)
    return {
      endpoint,
      owner_player_id: city.player_id,
      cell_id: city.cell_id,
      coordinates: cell.coordinates,
      label: city.name,
      permanent: true,
    }
  }
  const outpost = await swallowNotFound(() => repository.outpost.getById(endpoint.id))
  if (!outpost) {
    return null
  }
  const cell = await repository.cell.getById(outpost.cell_id)
  return {
    endpoint,
    owner_player_id: outpost.player_id,
    cell_id: outpost.cell_id,
    coordinates: cell.coordinates,
    label: 'Avant-poste',
    permanent: outpost.type === OutpostType.PERMANENT,
  }
}

/** Whether both players are members of the same alliance right now (033). */
async function areAllies(player_id: string, other_player_id: string): Promise<boolean> {
  if (player_id === other_player_id) {
    return false
  }
  const repository = Factory.getRepository()
  const [
    mine,
    theirs,
  ] = await Promise.all([
    repository.alliance.findMembership(player_id),
    repository.alliance.findMembership(other_player_id),
  ])
  return Boolean(mine && theirs && mine.alliance_id === theirs.alliance_id)
}

/** Relation of a destination to the route owner: own, an ally's city, or anything else. */
async function destinationRelation({
  player_id,
  destination,
}: {
  player_id: string
  destination: ResolvedRouteEndpoint
}): Promise<RouteDestinationRelation> {
  if (destination.owner_player_id === player_id) {
    return 'self'
  }
  if (destination.endpoint.kind === 'city' && await areAllies(player_id, destination.owner_player_id)) {
    return 'ally'
  }
  return 'other'
}

/**
 * Why a destination can no longer receive the route's trips, `null` when it can (§4, §5). A city taken from its owner
 * changed faction (attacks only cross factions, 024): « Destination perdue »; a city of the same faction whose owner
 * is no longer an ally: « Plus allié »; an ally who refuses the sender: « Refusée par le destinataire ».
 */
export async function destinationProblem({
  player_id,
  destination,
}: {
  player_id: string
  destination: ResolvedRouteEndpoint | null
}): Promise<'destination_lost' | 'not_ally' | 'refused' | null> {
  if (!destination) {
    return 'destination_lost'
  }
  if (destination.owner_player_id === player_id) {
    return null
  }
  if (destination.endpoint.kind === 'outpost') {
    return 'destination_lost'
  }
  const repository = Factory.getRepository()
  const [
    sender,
    owner,
  ] = await Promise.all([
    repository.player.get(player_id),
    repository.player.get(destination.owner_player_id),
  ])
  if (sender.faction_code !== owner.faction_code) {
    return 'destination_lost'
  }
  if (!await areAllies(player_id, destination.owner_player_id)) {
    return 'not_ally'
  }
  if (await repository.resource_route.isRefused({
    player_id: destination.owner_player_id,
    refused_player_id: player_id,
  })) {
    return 'refused'
  }
  return null
}

/**
 * Units of the player stationed on `cell_id` that no exchange order (035) and no other route reserves: the
 * availability audit with route assignments subtracted.
 */
export async function availableRouteCarriers({
  player_id,
  cell_id,
  except_route_id,
}: {
  player_id: string
  cell_id: string
  except_route_id: string | null
}): Promise<TroopCount[]> {
  const repository = Factory.getRepository()
  const [
    troops,
    exchange_reservations,
    route_reservations,
  ] = await Promise.all([
    repository.troop.listInCell({
      cell_id,
      player_id,
    }),
    repository.exchange.listReservedInCell({
      cell_id,
      player_id,
    }),
    repository.resource_route.listReservedInCell({
      cell_id,
      player_id,
      except_route_id,
    }),
  ])
  return ExchangeService.availableTroops({
    troops: troops.map(troop => ({
      code: troop.code,
      count: troop.count,
    })),
    reservations: [
      ...exchange_reservations,
      ...route_reservations,
    ],
  })
}

/** Warehouses of the city or outpost (`water` absent = unlimited). */
export async function endpointWarehouses(endpoint: ResolvedRouteEndpoint): Promise<WarehouseCapacity> {
  return endpoint.endpoint.kind === 'city'
    ? ProductionService.getCityWarehousesCapacity({ city_id: endpoint.endpoint.id })
    : ProductionService.getOutpostWarehousesCapacity({ player_id: endpoint.owner_player_id })
}

/**
 * Checks a full definition (§1) for `player_id`: endpoints, alliance, refusal, water, capacity and carriers at the
 * origin. `route` is the route being edited or resumed: its own reservation is not counted against it, and while its
 * carriers travel the units they will bring home count as available.
 */
export async function validateRouteDefinition({
  player_id,
  input,
  route,
}: {
  player_id: string
  input: RouteDefinitionInput
  route: ResourceRoute | null
}): Promise<RouteDefinition> {
  const repository = Factory.getRepository()
  if (!isEndpoint(input.origin)) {
    throw new Error(RouteError.INVALID_ORIGIN)
  }
  if (!isEndpoint(input.destination)) {
    throw new Error(RouteError.INVALID_DESTINATION)
  }
  const name = RouteService.assertName(input.name)
  const cargo = RouteService.assertCargo(input.cargo)
  const rule = RouteService.assertRule(input.rule)
  const carriers = RouteService.assertCarriers(input.carriers)

  const origin = await resolveRouteEndpoint(input.origin)
  if (!origin || origin.owner_player_id !== player_id || !origin.permanent) {
    throw new Error(RouteError.INVALID_ORIGIN)
  }
  // Slice 070: no route leaves an occupied place (v1).
  if (await Factory.getOccupationPort().openOnCell(origin.cell_id)) {
    throw new Error(OccupationError.ROUTE_BLOCKED)
  }
  const destination = await resolveRouteEndpoint(input.destination)
  if (!destination || !destination.permanent) {
    throw new Error(RouteError.INVALID_DESTINATION)
  }
  const relation = await destinationRelation({
    player_id,
    destination,
  })
  RouteService.assertDestination({
    origin_kind: origin.endpoint.kind,
    destination_kind: destination.endpoint.kind,
    relation,
    same_place: origin.cell_id === destination.cell_id,
  })
  if (relation === 'ally' && await repository.resource_route.isRefused({
    player_id: destination.owner_player_id,
    refused_player_id: player_id,
  })) {
    throw new Error(RouteError.REFUSED)
  }
  RouteService.assertNoWaterToOutpost({
    cargo,
    rule,
    destination_kind: destination.endpoint.kind,
  })

  const logistics = await AppService.getLogisticsModifier({ player_id })
  RouteService.assertCapacity({
    cargo,
    carriers,
    carrier_capacity_multiplier: logistics.transport_capacity,
  })

  const same_origin = route !== null && route.origin.kind === origin.endpoint.kind && route.origin.id === origin.endpoint.id
  const available = await availableRouteCarriers({
    player_id,
    cell_id: origin.cell_id,
    except_route_id: route?.id ?? null,
  })
  // Carriers of this route on their way home come back to the same origin.
  const travelling = same_origin && route.on_trip ? route.carriers : []
  const reachable = available.map(troop => ({
    code: troop.code,
    count: troop.count + (travelling.find(carrier => carrier.code === troop.code)?.count ?? 0),
  }))
  for (const carrier of travelling) {
    if (!reachable.some(troop => troop.code === carrier.code)) {
      reachable.push({ ...carrier })
    }
  }
  if (!RouteService.carriersAvailable({
    carriers,
    available: reachable,
  })) {
    throw new Error(RouteError.CARRIERS_UNAVAILABLE)
  }

  return {
    name: name ?? RouteService.defaultName({
      origin: origin.label,
      destination: destination.label,
    }),
    origin,
    destination,
    relation,
    carriers,
    cargo,
    rule,
  }
}

export async function getOwnRouteOrThrow({
  player_id,
  route_id,
}: {
  player_id: string
  route_id: string
}): Promise<ResourceRoute> {
  const route = await Factory.getRepository().resource_route.findById(route_id)
  if (!route || route.player_id !== player_id) {
    throw new Error(RouteError.NOT_FOUND)
  }
  return route
}

/** What happened to a route, for `route:updated`. */
type RouteUpdateEvent = 'created' | 'updated' | 'departed' | 'skipped' | 'paused' | 'resumed' | 'deleted' | 'arrived' | 'home'

/** `route:updated` to the owner once the transaction commits. */
export function emitRouteUpdated({
  player_id,
  route_id,
  event,
  pause_reason = null,
  skip_reason = null,
  report_id = null,
}: {
  player_id: string
  route_id: string
  event: RouteUpdateEvent
  pause_reason?: RoutePauseReason | null
  skip_reason?: RouteSkipReason | null
  report_id?: string | null
}): void {
  Factory.afterCommit(() => Factory.getEventBus().emit(AppEvent.RouteUpdated, {
    player_id,
    route_id,
    event,
    pause_reason,
    skip_reason,
    report_id,
  }))
}

/** Pauses routes for a game reason (not the player's), with `route:updated` to each owner. */
export async function pauseRoutes({
  routes,
  reason,
}: {
  routes: ResourceRoute[]
  reason: RoutePauseReason
}): Promise<void> {
  const active = routes.filter(route => route.state === 'active')
  await Factory.getRepository().resource_route.setPaused({
    route_ids: active.map(route => route.id),
    reason,
  })
  for (const route of active) {
    emitRouteUpdated({
      player_id: route.player_id,
      route_id: route.id,
      event: 'paused',
      pause_reason: reason,
    })
  }
}

/** Records a skipped departure (§2): one history line per reason in a row; never pauses. */
export async function recordRouteSkip({
  route,
  reason,
  at,
}: {
  route: ResourceRoute
  reason: RouteSkipReason
  at: number
}): Promise<void> {
  await Factory.getRepository().resource_route.addSkip({
    route_id: route.id,
    at,
    reason,
    keep: ROUTE_LOG_LIMIT,
  })
  emitRouteUpdated({
    player_id: route.player_id,
    route_id: route.id,
    event: 'skipped',
    skip_reason: reason,
  })
}
