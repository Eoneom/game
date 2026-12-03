import type { CarrierReservation } from '#core/exchange/type'
import type {
  RouteAmounts,
  RouteEndpoint,
  RouteTripOutcome,
} from '#core/route/type'
import type { MovementEntity } from '#core/troop/movement/entity'
import type { TroopCount } from '#core/troop/type'

/**
 * What earlier slices ask the resource routes (slice 061): the carriers reserved by routes (availability audit of
 * 010 / 035), and the hooks of trip arrivals, returns, battles, alliance splits and settling. Tests bind a neutral
 * adapter.
 */
export interface ResourceRoutePort {
  /** Carriers assigned to the player's routes leaving from `cell_id` while they are home, per code. */
  reservedCarriers(args: { cell_id: string, player_id: string, except_route_id?: string | null }): Promise<CarrierReservation[]>
  /** A route trip reached its destination (transport finish): history, pause, the ally's report and radio. */
  onTripArrived(args: {
    movement: MovementEntity
    outcome: RouteTripOutcome
    deposited: RouteAmounts
    /** Owner of the ally's city that received the cargo. */
    ally_player_id: string | null
    arrived_at: number
  }): Promise<void>
  /** The carriers of a route trip are home (base finish). */
  onTripHome(args: { movement: MovementEntity, arrived_at: number }): Promise<void>
  /**
   * After a battle on a cell (outcomes written): carriers lost at a route origin leave their routes. A settlement that
   * is gone (`lost`: an abandoned outpost; settlements never change hands since slice 070) deletes the routes leaving
   * it and pauses the routes toward it.
   */
  onSettlementBattle(args: { cell_id: string, defender_player_id: string, lost?: RouteEndpoint | null, at: number }): Promise<void>
  /** Slice 068: a route trip halted or redirected by its owner leaves its route with these carriers. */
  onTripDiverted(args: { movement: MovementEntity, carriers: TroopCount[], at: number }): Promise<void>
  /** Slice 068: carriers of a route trip died in a field battle; `wiped` when none is left. */
  onTripLosses(args: { movement: MovementEntity, lost: TroopCount[], wiped: boolean, at: number }): Promise<void>
  /** Players left an alliance (leave, kick, dissolve): routes between them and the others pause (« Plus allié »). */
  onAllianceSplit(args: { departed_ids: string[], remaining_ids: string[], at: number }): Promise<void>
  /** An outpost became a city on the same cell: its routes follow it. */
  onOutpostSettled(args: { outpost_id: string, city_id: string }): Promise<void>
}
