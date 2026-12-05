/** What the site reads send (slice 049). Relative imports only: re-exported by the API client (slice 073). */
import type {
  ChainId,
  RelicCode,
} from '../journal/constant/arc'
import type { Coordinates } from '../world/value/coordinates'
import type {
  SiteKind,
  SiteTypeCode,
} from './constant/type'

/** A site of interest visible to the viewer (slice 049). */
export interface WorldSite {
  id: string
  kind: SiteKind
  /** Public type, or `trace` / `dig` for private sites (surfacing sites use `dig`). */
  type: SiteTypeCode | 'trace' | 'dig'
  /** « Bunker effondré », or the chain's name for the site. */
  name: string
  /** One line for the map drawer; empty for private sites. */
  description: string
  coordinates: Coordinates
  /** `null` for private sites. */
  tier: 1 | 2 | 3 | null
  /** Public only. */
  visits_left: number | null
  /** Public: the viewer already used their visit. */
  visited_by_me: boolean
  /** Public only (ms). */
  expires_at: number | null
  /** Private only. */
  chain: { id: ChainId, title: string, step: number } | null
  /** Surfacing only (slice 050). */
  relic: { code: RelicCode, name: string } | null
  /** An own expedition is on its way or waiting here. */
  has_my_expedition: boolean
  /** The viewer's pending site event here, if any. */
  pending_site_event_id: string | null
}
