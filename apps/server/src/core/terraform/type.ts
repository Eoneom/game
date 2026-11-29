/** Relative imports only: shared with the API client (slice 060). */
import type {
  OUTPOST_TERRAFORM_TYPES,
  TERRAFORM_RESOURCES,
  TERRAFORM_TIERS,
  TERRAFORM_TRACKS,
} from './constant'

export type TerraformResource = typeof TERRAFORM_RESOURCES[number]
export type TerraformTier = typeof TERRAFORM_TIERS[number]
export type TerraformTrack = typeof TERRAFORM_TRACKS[number]
export type OutpostTerraformType = typeof OUTPOST_TERRAFORM_TYPES[number]

/** The bonus a cell carries per resource (« aménagement »); 0 when never improved. */
export type CellImprovement = Record<TerraformResource, number>

/** What one run costs: plasma first, water only on the `aquifer` track. */
export interface TerraformCost {
  plastic: number
  mushroom: number
  plasma: number
  water: number
}

/** A running city project (one per city). */
export interface TerraformProject {
  id: string
  city_id: string
  track: TerraformTrack
  tier: TerraformTier
  started_at: number
  finish_at: number
}

/**
 * An outpost improvement order: `convoy` while its materials travel, `working` once they arrived, `paused` after a
 * battle the outpost did not win (§3).
 */
export type TerraformWorkStatus = 'convoy' | 'working' | 'paused'

export interface TerraformWork {
  id: string
  outpost_id: string
  player_id: string
  /** The city that sent the materials; `null` once it is gone. */
  source_city_id: string | null
  type: OutpostTerraformType
  tier: TerraformTier
  /** The convoy while it travels; `null` once it arrived. */
  movement_id: string | null
  /** Work time on site, fixed when ordered (station level of the source city, engineer). */
  duration_ms: number
  started_at: number | null
  finish_at: number | null
  /** Work time left while paused. */
  remaining_ms: number | null
  status: TerraformWorkStatus
}

/** Why a `terraform` report was written. */
export type TerraformReportEvent = 'finished' | 'cancelled' | 'intercepted'

/** `terraform` report metadata (§5). */
export interface ReportTerraformMetadata {
  event: TerraformReportEvent
  location: { kind: 'city' | 'outpost', id: string, name: string | null }
  resource: TerraformResource
  /** City track or outpost type. */
  project: TerraformTrack | OutpostTerraformType
  tier: TerraformTier
  /** What the run added (0 when cancelled); can be below the tier's gain near the cap. */
  gain: number
  /** Effective coefficient before and after the run. */
  coefficient_before: number
  coefficient_after: number
  /** Why it was cancelled: `captured`, `abandoned`, `player` or `destination_lost`. */
  reason: 'captured' | 'abandoned' | 'player' | 'destination_lost' | null
}
