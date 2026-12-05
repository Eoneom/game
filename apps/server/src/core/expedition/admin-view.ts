/** What the site admin reads send (slice 049). Relative imports only: re-exported by the API client (slice 073). */
import type { SiteKind } from '../site/constant/type'
import type { Coordinates } from '../world/value/coordinates'

/** One site as the operator sees it (slice 049). */
export interface AdminSite {
  id: string
  kind: SiteKind
  type: string
  name: string
  coordinates: Coordinates
  tier: number | null
  visits_left: number | null
  owner_player_id: string | null
  owner_name: string | null
  chain_id: string | null
  chain_step: number | null
  spawned_at: number
  expires_at: number | null
  depleted_at: number | null
  pending_events: number
}

/** `GET /admin/sites` (slice 049). */
export interface AdminSitesView {
  sites: AdminSite[]
  pending_events: number
  target_count: number
}
