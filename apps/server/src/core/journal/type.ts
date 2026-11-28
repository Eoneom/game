import type { ChainId } from '#core/journal/constant/arc'

/** One owned fragment, readable even if its definition later disappears (slice 049). Times in ms. */
export interface JournalFragmentRecord {
  player_id: string
  fragment_id: string
  arc: string
  title: string
  rendered_text: string
  site_event_id: string | null
  acquired_at: number
  read_at: number | null
}

export type ChainStatus = 'in_progress' | 'completed'

export interface ChainProgressRecord {
  player_id: string
  chain_id: ChainId
  /** Last owned step. */
  step: number
  status: ChainStatus
  started_at: number
  completed_at: number | null
}

export interface WorldJournalEntryRecord {
  entry_code: string
  world_event_id: string | null
  unlocked_at: number
}
