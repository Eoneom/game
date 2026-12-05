/** What the Journal reads send (slices 049, 059). Relative imports only: re-exported by the API client (slice 073). */
import type { Coordinates } from '../world/value/coordinates'
import type {
  ArcId,
  RelicCode,
} from './constant/arc'

/**
 * The viewer's Journal (slices 049, 059): discovered arcs only, their owned fragments and chain progress. Never an
 * undiscovered arc, a total or the title of a missing fragment: gaps are computed from `order`.
 */
export interface JournalView {
  /** `false` until the first fragment or the first unlocked « Chroniques du monde » entry: no arcs, the Journal is hidden. */
  visible: boolean
  /** The opening page « Le carnet » was already shown. */
  opened: boolean
  /** A relic clue exists: a fragment with a relic hint, a chain fragment or a relic copy (« Reliques » tab). */
  relics_tab: boolean
  arcs: {
    id: ArcId
    title: string
    kind: 'lore' | 'chain' | 'world'
    /** Every fragment of the arc is owned. */
    complete: boolean
    /** Owned fragments (no total). */
    found: number
    chain: {
      relic: RelicCode
      acquisition: 'rebuild' | 'excavate'
      status: 'in_progress' | 'completed'
      open_site: { id: string, name: string, coordinates: Coordinates } | null
    } | null
    /** Owned fragments only, by `order`. */
    fragments: { id: string, order: number, title: string, acquired_at: number, unread: boolean }[]
  }[]
  unread_count: number
}

/** `GET /journal/fragment/:fragment_id`: one owned fragment with its text. */
export interface JournalFragmentView {
  id: string
  arc: ArcId
  order: number
  title: string
  source: string
  /** The text rendered when the fragment was found. */
  text: string
  acquired_at: number
  site_event_id: string | null
  relic_hint: RelicCode | null
  /** The next owned fragment of the arc (« Fragment suivant »). */
  next_fragment_id: string | null
}
