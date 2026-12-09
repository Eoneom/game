import { TroopCode } from '@server-core/troop/constant/code'
import { MovementAction } from '@server-core/troop/constant/movement-action'
import { GenericResponse } from '../../../response'
import { Coordinates } from '../../shared/coordinates'
import { Resource } from '../../shared/resource'
import type { Stance } from '@server-core/expedition/constant/stance'
import type { SiteKind } from '@server-core/site/constant/type'
import type { OccupationRefusal } from '@server-core/occupation/constant'

export interface TroopMovementEstimateRequest {
  /** For a redirection preview (`movement_id`), ignored: the movement's current cell is used. */
  origin: Coordinates
  /** Omitted for an `intercept`: the server picks the meeting cell (slice 068 §6.2). */
  destination?: Coordinates
  /** The movement an `intercept` hunts (slice 068). */
  target_movement_id?: string
  /** Redirection preview of this movement (slice 068 §5): from its current cell, regrouping included. */
  movement_id?: string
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
  /** An `intercept`'s meeting (slice 068 §6.2): where, when the target enters it, when the interceptor gets there. */
  interception: { coordinates: Coordinates, meet_at: number, arrive_at: number, wait_ms: number } | null
  /** « Interception impossible : trop lent ». */
  intercept_error: 'too_slow' | null
  /** Seconds of regrouping included in `duration` (redirection preview); 0 otherwise. */
  regroup: number
  /** Slice 077: mushroom per game hour of the sent units En campagne (« Entretien en campagne : 1 900/h »). */
  upkeep_per_hour?: number
  /** Slice 077: the same units En ville, for comparison (« en ville : 1 050/h »). */
  upkeep_per_hour_en_ville?: number
  /** World events behind the duration factor (slice 076): storm 1.25 or mist 1.1, wind 0.8. */
  world_events?: { code: string, multiplier: number }[]
  /**
   * Slice 070, an `attack` toward a city or a permanent outpost: the wizard offers « Piller » / « Occuper »;
   * « Occuper » is disabled during the répit; an occupied place of the player or an ally is a liberation (no mode).
   */
  attack_target?: {
    settlement: boolean
    occupation_allowed: boolean
    occupation_refusal: OccupationRefusal | null
    occupied: boolean
    liberation: boolean
  } | null
}

export type TroopMovementEstimateResponse = GenericResponse<TroopMovementEstimateDataResponse>
