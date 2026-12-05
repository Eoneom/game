/** What the expedition reads send (slice 049). Relative imports only: re-exported by the API client (slice 073). */
import type { SiteKind } from '../site/constant/type'
import type { TroopCode } from '../troop/constant/code'
import type { Coordinates } from '../world/value/coordinates'
import type { Stance } from './constant/stance'

/** A site event as its owner sees it (slice 049): never weights nor outcomes before resolving. */
export interface ExpeditionEventView {
  id: string
  status: 'pending' | 'resolved' | 'expired'
  site: { id: string | null, kind: SiteKind, name: string, type: string, tier: 1 | 2 | 3 | null, coordinates: Coordinates }
  movement_id: string | null
  arrived_at: number
  expires_at: number
  /** `image`: the site type art path (slice 047 conventions). */
  event: { title: string, text: string, image: string }
  choices: {
    id: string
    stance: Stance
    label: string
    hint: string | null
    available: boolean
    requirement_text: string | null
    /** Slice 056: the likely outcome, shown to members of the Fouilleurs only; `null` otherwise. */
    likely_outcome?: string | null
  }[]
  default_choice_id: string
  troops: { code: TroopCode, count: number }[]
  transport_capacity: number
  /** Present once resolved. */
  result: { choice_id: string | null, text: string, report_id: string | null } | null
}
