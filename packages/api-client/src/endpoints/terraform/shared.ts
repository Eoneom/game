import type {
  CellImprovement,
  OutpostTerraformType,
  ReportTerraformMetadata,
  TerraformCost,
  TerraformTier,
  TerraformTrack,
} from '@server-core/terraform/type'
import type {
  TerraformCityData,
  TerraformOutpostData,
} from '@server-core/terraform/view'
import { GenericResponse } from '../../response'

/** The terraforming read models live in the server core (slice 073). */
export type {
  TerraformCityData,
  TerraformCityTierItem,
  TerraformCityTrack,
  TerraformCoefficient,
  TerraformOutpostData,
  TerraformOutpostType,
  TerraformSourceCity,
  TerraformTierItem,
  TerraformWorkItem,
} from '@server-core/terraform/view'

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
