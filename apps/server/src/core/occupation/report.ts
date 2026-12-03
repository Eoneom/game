/** Occupation reports (slice 070 §9). Relative imports only: re-exported by the API client. */
import type { TroopCode } from '../troop/constant/code'
import type { Coordinates } from '../world/value/coordinates'
import type {
  OccupationEndReason,
  OccupationLocationKind,
  OccupationPolicy,
  TributeStock,
} from './constant'

export type ReportOccupationEvent = 'started' | 'ended' | 'policy'

/** `occupation` report, for the owner and the occupier: a start, an end or a policy change. */
export interface ReportOccupationMetadata {
  event: ReportOccupationEvent
  occupation_id: string
  location: { kind: OccupationLocationKind, id: string, name: string | null }
  coordinates: Coordinates
  owner_player_id: string
  occupier_player_id: string
  started_at: number
  /** Start: the « Occuper » battle. */
  battle_id: string | null
  /** End: why, after how long, and the tribute hauled away over the whole occupation. */
  end_reason: OccupationEndReason | null
  duration_ms: number | null
  tribute_hauled: number | null
  /** End: the tribute stock that went back to the place. */
  tribute_returned: TributeStock | null
  /** Policy change. */
  policy: OccupationPolicy | null
  previous_policy: OccupationPolicy | null
}

/** `occupation_sabotage` report, for the occupier and the owner: the losses of the last 6 h and the resistance trend. */
export interface ReportOccupationSabotageMetadata {
  occupation_id: string
  location: { kind: OccupationLocationKind, id: string, name: string | null }
  coordinates: Coordinates
  owner_player_id: string
  occupier_player_id: string
  losses: { code: TroopCode, count: number }[]
  resistance_from: number
  resistance_to: number
  period_start: number
  period_end: number
}
