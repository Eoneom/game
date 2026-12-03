import { TroopCode } from '@server-core/troop/constant/code'
import { MovementAction } from '@server-core/troop/constant/movement-action'
import { GenericResponse } from '../../../response'
import { Coordinates } from '../../shared/coordinates'
import { Resource } from '../../shared/resource'
import type { Stance } from '@server-core/expedition/constant/stance'
import type { SiteKind } from '@server-core/site/constant/type'

export interface TroopMovementEstimateRequest {
  origin: Coordinates
  destination: Coordinates
  troop_codes: TroopCode[]
  troops?: {
    code: TroopCode
    count: number
  }[]
  resources?: Resource
  /** `collect` on the origin's own cell takes the fixed local pickup duration (slice 048). */
  action?: MovementAction
  /** Accepted for symmetry with the create request (slice 049); does not change the estimate. */
  site_stance?: Stance
}

export interface TroopMovementEstimateDataResponse {
  /** Cost of the fastest path (slice 055 §4). */
  distance: number
  /** Turn points of the fastest path as [x, y], origin and destination included: the polyline the map draws. */
  path: [number, number][]
  /** « Itinéraire : 34 cases, dont 12 de route ». */
  route: {
    steps: number
    road_steps: number
  }
  /** Seconds (not ms). */
  duration: number
  speed: number
  transport_capacity: number
  destination_capacity_exceeded: boolean
  /** Bonuses applied by the estimate (slice 045). */
  modifiers: {
    /** Owner's Propulsion tactique level (slice 027); speeds up movements with `combat` units. */
    propulsion_level: number
    /** Faction logistics speed bonus for movements without `combat` units (slice 039). */
    non_combat_speed_multiplier: number
    /** Faction logistics bonus on carrier capacity (slice 039). */
    carrier_capacity_multiplier: number
    /** Relic speed multiplier of this movement (slice 050); absent = 1. */
    relic_speed_multiplier?: number
  }
  /** The site visible to the viewer on the destination (slice 049). */
  site: { id: string, name: string, kind: SiteKind, tier: 1 | 2 | 3 | null, visited_by_me: boolean } | null
  /**
   * The path crosses a visible territory of a player who is neither the sender nor a current ally (slice 065): the
   * wizard says « Ce trajet traverse un territoire étranger » for an attack or a spy. No owner is named.
   */
  crosses_foreign_territory: boolean
}

export type TroopMovementEstimateResponse = GenericResponse<TroopMovementEstimateDataResponse>
