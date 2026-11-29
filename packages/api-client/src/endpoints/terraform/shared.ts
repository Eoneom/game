import type { TroopCode } from '@server-core/troop/constant/code'
import type {
  CellImprovement,
  OutpostTerraformType,
  ReportTerraformMetadata,
  TerraformCost,
  TerraformResource,
  TerraformTier,
  TerraformTrack,
  TerraformWorkStatus,
} from '@server-core/terraform/type'
import { GenericResponse } from '../../response'
import { Coordinates } from '../shared/coordinates'

/** One resource of the settlement's cell: terrain base, terraforming bonus and effective value (`min(3.5, base + bonus)`). */
export interface TerraformCoefficient {
  resource: TerraformResource
  base: number
  bonus: number
  effective: number
  cap_reached: boolean
}

/** One repeatable run: fixed gain and cost; `applied_gain` is what it would add now (less near the cap). */
export interface TerraformTierItem {
  tier: TerraformTier
  gain: number
  applied_gain: number
  cost: TerraformCost
  /** Station level that unlocks it (in the city, or in the convoy's source city). */
  station_level: number
}

export type TerraformCityTierItem = TerraformTierItem & {
  unlocked: boolean
  /** Ms of game time divided by `GAME_TIME_SCALE`, at this station level. */
  duration_ms: number
}

export type TerraformCityTrack = TerraformCoefficient & {
  track: TerraformTrack
  tiers: TerraformCityTierItem[]
}

/** `GET /city/:city_id/terraform` (slice 060 §5). */
export interface TerraformCityData {
  city_id: string
  station_level: number
  station_max_level: number
  cap: number
  /** Share of the cost given back on cancel. */
  cancel_refund: number
  tracks: TerraformCityTrack[]
  project: {
    track: TerraformTrack
    tier: TerraformTier
    resource: TerraformResource
    started_at: number
    finish_at: number
    /** What a cancel gives back. */
    refund: TerraformCost
  } | null
}

export type TerraformOutpostType = TerraformCoefficient & {
  type: OutpostTerraformType
  tiers: TerraformTierItem[]
}

/** A city that can send the convoy: its station, stock, engineers, and per tier the carriers it would load. */
export interface TerraformSourceCity {
  city_id: string
  name: string
  coordinates: Coordinates
  station_level: number
  /** Work time on site with this city's station, and with an engineer. */
  duration_ms: number
  engineer_duration_ms: number
  /** Free « Ingénieurs de chantier » in the city (slice 056). */
  engineers: number
  stock: TerraformCost
  tiers: Record<TerraformTier, {
    /** Carriers picked for this tier's cargo, `null` when the city has not enough. */
    carriers: { code: TroopCode, count: number }[] | null
    /** Travel time of those carriers (ms), `null` without carriers or path. */
    travel_ms: number | null
  }>
}

/** The outpost's order: its convoy, then its work on site. */
export interface TerraformWorkItem {
  type: OutpostTerraformType
  tier: TerraformTier
  resource: TerraformResource
  status: TerraformWorkStatus
  source_city_id: string | null
  movement_id: string | null
  /** Convoy arrival, while it travels. */
  arrive_at: number | null
  started_at: number | null
  finish_at: number | null
  /** Work time left while paused. */
  remaining_ms: number | null
  duration_ms: number
}

/** `GET /outpost/:outpost_id/terraform` (slice 060 §5). */
export interface TerraformOutpostData {
  outpost_id: string
  permanent: boolean
  cap: number
  types: TerraformOutpostType[]
  work: TerraformWorkItem | null
  sources: TerraformSourceCity[]
}

export interface TerraformCityStartRequest {
  city_id: string
  track: TerraformTrack
  tier: TerraformTier
}

export interface TerraformOutpostOrderRequest {
  outpost_id: string
  type: OutpostTerraformType
  tier: TerraformTier
  city_id: string
  /** Send one free « Ingénieur de chantier » with the convoy: work time halved. */
  engineer?: boolean
}

export type TerraformCityResponse = GenericResponse<TerraformCityData>
export type TerraformOutpostResponse = GenericResponse<TerraformOutpostData>
export type TerraformOrderResponse = GenericResponse<TerraformOutpostData & { movement_id: string }>
export type TerraformCancelResponse = GenericResponse<{ refund: TerraformCost | null }>

export type {
  CellImprovement,
  ReportTerraformMetadata,
}
