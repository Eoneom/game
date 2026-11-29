import { GenericResponse } from '../../response'

export type AdminSystemPlayerSummary = {
  id: string
  name: string
}

export interface AdminSystemPlayerObservabilityDataResponse {
  is_admin: boolean
  system_players?: AdminSystemPlayerSummary[]
}

export type AdminSystemPlayerObservabilityResponse =
  GenericResponse<AdminSystemPlayerObservabilityDataResponse>

export type SystemPlayerTickAttempt = {
  category: string
  result: 'skipped' | 'success'
  /** Goal the step served (slice 058). */
  goal?: string
  /** Why a skipped attempt failed. */
  reason?: string
}

export type SystemPlayerTickObservabilityOutcome = 'success' | 'partial' | 'idle' | 'error'

export type SystemPlayerTickCommittedAction = {
  category: string
  goal?: string
  payload: Record<string, unknown>
}

/** WebSocket payload for `system-player:action-committed` (admin fan-out). */
export type SystemPlayerTickObservabilityMessage = {
  type: 'system-player:action-committed'
  committed_at: number
  player_id: string
  player_name: string
  tick_index: number
  outcome: SystemPlayerTickObservabilityOutcome
  attempts: SystemPlayerTickAttempt[]
  summary: string
  committed_actions?: SystemPlayerTickCommittedAction[]
  /** Present only when `outcome` is `error`. */
  payload?: Record<string, unknown>
}
