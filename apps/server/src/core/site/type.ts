import type { SiteTier } from '#core/site/constant/rules'
import type {
  SiteKind,
  SiteTypeCode,
} from '#core/site/constant/type'
import type {
  ChainId,
  RelicCode,
} from '#core/journal/constant/arc'
import type { Coordinates } from '#core/world/value/coordinates'

/** A site of interest on a world cell (slice 049). Times in ms. */
export interface Site {
  id: string
  kind: SiteKind
  /** Public type, or `trace` / `dig` for private sites (surfacing sites use `dig`). */
  type: SiteTypeCode | 'trace' | 'dig'
  cell_id: string
  coordinates: Coordinates
  tier: SiteTier | null
  visits_left: number | null
  owner_player_id: string | null
  chain_id: ChainId | null
  /** Private sites: the chain step whose event is played here. */
  chain_step: number | null
  relic_code: RelicCode | null
  world_event_id: string | null
  spawned_at: number
  expires_at: number | null
  depleted_at: number | null
  /** Dig sites: when the one-time consolation of an empty dig was given (slice 050); absent = never. */
  consolation_at?: number | null
}

/** What a site event keeps of its site, so history survives the site's deletion. */
export interface SiteSnapshot {
  kind: SiteKind
  type: Site['type']
  name: string
  tier: SiteTier | null
  coordinates: Coordinates
  chain_id: ChainId | null
  chain_step: number | null
}
