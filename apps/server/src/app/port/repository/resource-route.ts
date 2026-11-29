import type { CarrierReservation } from '#core/exchange/type'
import type {
  ResourceRoute,
  RouteEndpoint,
  RouteLogEntry,
  RoutePauseReason,
  RouteSkipReason,
  RouteTripDetail,
} from '#core/route/type'

/** Resource routes, their carriers and history, and the alliance route refusals (slice 061). */
export interface ResourceRouteRepository {
  create(route: ResourceRoute): Promise<void>
  /** Definition, carriers and state (the carriers are replaced). */
  save(route: ResourceRoute): Promise<void>
  /** Carriers go with it; its trips keep running without a route (`movement.route_id` set null). */
  delete(route_id: string): Promise<void>
  findById(route_id: string): Promise<ResourceRoute | null>
  listByPlayer(player_id: string): Promise<ResourceRoute[]>
  listActive(): Promise<ResourceRoute[]>
  /** Routes leaving from this city or outpost. */
  listByOrigin(endpoint: RouteEndpoint): Promise<ResourceRoute[]>
  /** Routes (of any player) delivering to this city or outpost. */
  listByDestination(endpoint: RouteEndpoint): Promise<ResourceRoute[]>
  /** Routes of `player_ids` to cities owned by `owner_ids` (alliance split, refusals). */
  listToCityOwners(args: { player_ids: string[], owner_ids: string[] }): Promise<ResourceRoute[]>
  /** Routes leaving from `cell_id` (the city or outpost on it) owned by `player_id`. */
  listLeavingCell(args: { cell_id: string, player_id: string }): Promise<ResourceRoute[]>
  /** A settled outpost became a city on the same cell: its routes follow it. */
  repointEndpoint(args: { from: RouteEndpoint, to: RouteEndpoint }): Promise<void>

  /**
   * Carriers assigned to the player's routes leaving from `cell_id` whose carriers are home (`on_trip` false), per
   * code, except `except_route_id`.
   */
  listReservedInCell(args: { cell_id: string, player_id: string, except_route_id?: string | null }): Promise<CarrierReservation[]>

  /** Whether a movement of the route (its trip or the carriers' return trip) is under way. */
  hasMovement(route_id: string): Promise<boolean>
  /** An attack is being fought on the cell (`battle.status = in_progress`). */
  hasBattleInProgress(cell_id: string): Promise<boolean>

  /** Newest first, at most `limit`. */
  listLog(args: { route_ids: string[], limit: number }): Promise<RouteLogEntry[]>
  /** Adds a trip line; trims the history to `keep` lines. */
  addTrip(args: { route_id: string, at: number, detail: RouteTripDetail, keep: number }): Promise<void>
  /** The trip of `movement_id` reached its destination. */
  completeTrip(args: { route_id: string, movement_id: string, detail: Pick<RouteTripDetail, 'delivered' | 'outcome' | 'arrived_at'> }): Promise<void>
  /** Adds a skip line, or bumps the newest line when it is a skip for the same reason; trims to `keep`. */
  addSkip(args: { route_id: string, at: number, reason: RouteSkipReason, keep: number }): Promise<void>

  setPaused(args: { route_ids: string[], reason: RoutePauseReason }): Promise<void>

  /** Players whose routes `player_id` refuses. */
  listRefusals(player_id: string): Promise<string[]>
  setRefusals(args: { player_id: string, refused_player_ids: string[] }): Promise<void>
  isRefused(args: { player_id: string, refused_player_id: string }): Promise<boolean>

  /** The `delivery` report of an ally (sender and route name). */
  createDeliveryMetadata(args: { report_id: string, sender_player_id: string, route_name: string }): Promise<void>
  getDeliveryMetadata(report_id: string): Promise<{ sender_player_id: string, route_name: string } | null>
}
