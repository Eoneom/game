import type {
  DockEntryCode,
  TutorialOutcome,
  TutorialState
} from '#core/onboarding/constant'

/** The player row as first steps read it (slice 066). */
export type OnboardingPlayer = {
  id: string
  name: string
  system_controlled: boolean
  created_at: number
  tutorial_state: TutorialState
  tutorial_closed_at: number | null
  tutorial_closed_step: number | null
}

/** A revealed dock entry (`player_dock_entry`). */
export type DockEntryRow = {
  entry: DockEntryCode
  revealed_at: number
  seen_at: number | null
}

/** Small counts the dock conditions read, in one round trip. */
export type DockCounts = {
  defenses_owned: number
  movements_in_progress: number
  reports: number
  letters_received: number
  journal_fragments: number
  exchange_orders: number
  /** Pending invitations to an alliance, not expired at `at`. */
  alliance_invitations: number
  /** World events announced or active. */
  world_events_now: number
  /** World events finished after `since`. */
  world_events_ended: number
}

/** First steps (slice 066): revealed dock entries and the tutorial columns of `player`. */
export type OnboardingRepository = {
  getPlayer(player_id: string): Promise<OnboardingPlayer>
  listDockEntries(args: { player_id: string }): Promise<DockEntryRow[]>
  /** Stores reveals, keeping a row already there (`on conflict do nothing`). */
  insertDockEntries(args: { player_id: string, entries: DockEntryCode[], revealed_at: number, seen_at: number | null }): Promise<void>
  /** Sets `seen_at` of a revealed entry not seen yet; no-op otherwise. */
  markDockEntrySeen(args: { player_id: string, entry: DockEntryCode, at: number }): Promise<void>
  /** Closes a `pending` tutorial; no-op in any other state. */
  closeTutorial(args: { player_id: string, outcome: TutorialOutcome, step: number, at: number }): Promise<void>
  readDockCounts(args: { player_id: string, since: number, at: number }): Promise<DockCounts>
  /**
   * Human players whose `meta:dock_backfill_version` is below `version` (or missing) and whose objective backfill
   * (`meta:backfill_version` ≥ `objective_version`) is done, by id, after `after_id`.
   */
  listPlayersToBackfill(args: { version: number, objective_version: number, after_id: string | null, limit: number }): Promise<string[]>
}
