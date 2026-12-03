/** Relative imports only: shared with the API client (slice 061). */
import type { TroopCode } from '../troop/constant/code'
import type { ROUTE_RESOURCES } from './constant'

export type RouteResource = typeof ROUTE_RESOURCES[number]

export type RouteAmounts = Record<RouteResource, number>

export type RouteEndpointKind = 'city' | 'outpost'

/** A city or an outpost, by id: the origin (own) or the destination (own, or an ally's city). */
export interface RouteEndpoint {
  kind: RouteEndpointKind
  id: string
}

/** Per resource: what one trip carries (0 = not carried) and what the origin always keeps. */
export type RouteCargo = Record<RouteResource, { amount: number, reserve: number }>

/** When a route leaves (§1). `every_ms` is game time, divided by `GAME_TIME_SCALE` when checked. */
export type RouteRule =
  | { kind: 'interval', every_ms: number }
  | { kind: 'origin_fill', percent: number }
  | { kind: 'destination_below', resource: RouteResource, amount: number }

export type RouteState = 'active' | 'paused'

/** Why a route is paused: by its owner, or by the game (§3–§5). */
export type RoutePauseReason =
  | 'player'
  | 'convoy_lost'
  | 'no_carriers'
  | 'destination_lost'
  | 'not_ally'
  | 'refused'
  /** Slice 068: a trip halted or redirected by its owner left the route (« Convoi détourné »). */
  | 'convoy_diverted'

/** Why a check did not send a trip (§2); a skip never pauses the route. */
export type RouteSkipReason =
  | 'carriers_away'
  | 'no_slot'
  | 'nothing_to_carry'
  | 'reserve_reached'

export interface RouteCarrier {
  code: TroopCode
  count: number
}

export interface ResourceRoute {
  id: string
  player_id: string
  name: string
  origin: RouteEndpoint
  destination: RouteEndpoint
  carriers: RouteCarrier[]
  cargo: RouteCargo
  rule: RouteRule
  state: RouteState
  pause_reason: RoutePauseReason | null
  last_departure_at: number | null
  /** From a departure until the carriers are home again. */
  on_trip: boolean
  created_at: number
}

/** How a trip ended at its destination. */
export type RouteTripOutcome = 'delivered' | 'refused' | 'not_ally' | 'destination_lost'

export interface RouteTripDetail {
  movement_id: string
  sent: RouteAmounts
  /** What reached the destination stock; `null` while the trip travels. */
  delivered: RouteAmounts | null
  outcome: RouteTripOutcome | null
  arrived_at: number | null
}

export interface RouteSkipDetail {
  reason: RouteSkipReason
  /** Consecutive checks skipped for the same reason (one log line, `at` = the latest). */
  count: number
}

export type RouteLogEntry =
  | { id: string, route_id: string, at: number, kind: 'trip', detail: RouteTripDetail }
  | { id: string, route_id: string, at: number, kind: 'skip', detail: RouteSkipDetail }
