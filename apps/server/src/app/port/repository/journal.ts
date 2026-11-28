import type {
  ChainProgressRecord,
  JournalFragmentRecord,
  WorldJournalEntryRecord,
} from '#core/journal/type'

/** The Journal: owned fragments, chain progress and shared world entries (slice 049). */
export type JournalRepository = {
  listFragments(query: { player_id: string }): Promise<JournalFragmentRecord[]>
  getFragment(query: { player_id: string, fragment_id: string }): Promise<JournalFragmentRecord | null>
  /** Inserts the fragment; `false` when the player already owns it. */
  addFragment(record: JournalFragmentRecord): Promise<boolean>
  markRead(params: { player_id: string, fragment_id: string, at: number }): Promise<void>
  listChainProgress(query: { player_id: string }): Promise<ChainProgressRecord[]>
  saveChainProgress(record: ChainProgressRecord): Promise<void>
  listWorldEntries(): Promise<WorldJournalEntryRecord[]>
  unlockWorldEntry(record: WorldJournalEntryRecord): Promise<void>
}
