/** What the resource route reads send (slice 061). Relative imports only: re-exported by the API client (slice 073). */
import type { TroopCode } from '../troop/constant/code'
import type { Coordinates } from '../world/value/coordinates'
import type {
  RouteAmounts,
  RouteCargo,
  RouteEndpointKind,
  RoutePauseReason,
  RouteRule,
  RouteSkipReason,
  RouteState,
  RouteTripOutcome,
} from './type'

/** An end of a route as the owner sees it; `label` and `coordinates` are `null` once the place is gone. */
export interface RouteEndpointItem {
  kind: RouteEndpointKind
  id: string
  /** City name, « Avant-poste » for an outpost. */
  label: string | null
  coordinates: Coordinates | null
  /** The owner when it is another player (an ally's city). */
  owner: { player_id: string, name: string, tag: string | null } | null
}

export type RouteHistoryItem =
  | {
    id: string
    kind: 'trip'
    at: number
    movement_id: string
    sent: RouteAmounts
    /** What reached the destination stock; `null` while the trip travels. */
    delivered: RouteAmounts | null
    outcome: RouteTripOutcome | null
    arrived_at: number | null
  }
  | {
    id: string
    kind: 'skip'
    /** The latest check skipped for this reason. */
    at: number
    reason: RouteSkipReason
    /** Checks in a row skipped for this reason. */
    count: number
  }

export interface RouteItem {
  id: string
  name: string
  origin: RouteEndpointItem
  destination: RouteEndpointItem
  carriers: { code: TroopCode, count: number }[]
  /** Transport capacity of the assigned carriers (faction logistics bonus included). */
  capacity: number
  cargo: RouteCargo
  rule: RouteRule
  state: RouteState
  pause_reason: RoutePauseReason | null
  last_departure_at: number | null
  /** The carriers are on a trip (or on their way home). */
  on_trip: boolean
  /** An interval route's next departure (the next check once due), `null` otherwise or while paused. */
  next_departure_at: number | null
  /** When the server next checks the routes. */
  next_check_at: number | null
  /** Last 20 trips and skips, newest first. */
  history: RouteHistoryItem[]
}
