import type { ArcId, RelicCode } from '@server-core/journal/constant/arc'
import { GenericResponse } from '../../response'
import { Coordinates } from '../shared/coordinates'

export type { ArcId }

/** The viewer's Journal (slice 049): arcs, owned fragments and chain progress. Never a title of a missing fragment. */
export interface JournalDataResponse {
  arcs: {
    id: ArcId
    title: string
    kind: 'lore' | 'chain' | 'world'
    /** `last_years` before its condition, chains not started. */
    locked: boolean
    owned: number
    total: number
    chain: {
      relic: RelicCode
      acquisition: 'rebuild' | 'excavate'
      /** Last owned step. */
      step: number
      status: 'not_started' | 'in_progress' | 'completed'
      open_site: { id: string, name: string, coordinates: Coordinates } | null
    } | null
    /** Owned fragments only, by `order`. */
    fragments: { id: string, order: number, title: string, acquired_at: number, unread: boolean }[]
  }[]
  unread_count: number
}

export type JournalResponse = GenericResponse<JournalDataResponse>

export interface JournalFragmentDataResponse {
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

export type JournalFragmentResponse = GenericResponse<JournalFragmentDataResponse>
