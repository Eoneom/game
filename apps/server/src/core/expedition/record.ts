import type { TroopProfile } from '#core/expedition/type'
import type { SiteSnapshot } from '#core/site/type'

export type SiteEventStatus = 'pending' | 'resolved' | 'expired'

/** Who picked the choice: the player, or the stance at the 6 h timeout. */
export type ChoiceBy = 'player' | 'timeout'

/** Kept on the resolved row: what the dialog shows afterwards. */
export interface SiteEventOutcomeRecord {
  outcome_id: string | null
  text: string
  report_id: string | null
}

/** One `site_event` row (slice 049). Times in ms. */
export interface SiteEventRecord {
  id: string
  player_id: string
  site_id: string | null
  site: SiteSnapshot
  movement_id: string | null
  event_id: string
  seed: number
  profile: TroopProfile
  status: SiteEventStatus
  default_choice_id: string
  choice_id: string | null
  choice_by: ChoiceBy | null
  outcome: SiteEventOutcomeRecord | null
  created_at: number
  expires_at: number
  resolved_at: number | null
}
