/** What the relic admin reads send (slice 050). Relative imports only: re-exported by the API client (slice 073). */
import type { RelicCode } from '../journal/constant/arc'
import type { Coordinates } from '../world/value/coordinates'

/** One relic copy as the operator sees it (slice 050 `GET /admin/relics`). */
export interface AdminRelicCopy {
  id: string
  relic_code: RelicCode
  relic_name: string
  copy_index: number
  state: 'unclaimed' | 'reserved' | 'held' | 'in_transit'
  dormant: boolean
  holder: { id: string, name: string } | null
  city: { id: string, name: string, coordinates: Coordinates } | null
  acquired_at: number | null
  acquired_via: string | null
  cooldowns: Record<string, number>
  rebuild_finishes_at: number | null
  transit_arrive_at: number | null
  active_effects: { power_id: string, ends_at: number }[]
  study: { kind: 'study' | 'awaken', finishes_at: number } | null
}
