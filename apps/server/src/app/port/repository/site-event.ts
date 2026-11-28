import type { SiteEventRecord } from '#core/expedition/record'

/** Site events drawn at expedition arrivals (slice 049). */
export type SiteEventRepository = {
  create(record: SiteEventRecord): Promise<void>
  getById(id: string): Promise<SiteEventRecord | null>
  /** Locks the row in the current transaction. */
  getForUpdate(id: string): Promise<SiteEventRecord | null>
  /** Writes status, choice, outcome and `resolved_at`. */
  update(record: SiteEventRecord): Promise<void>
  listPendingByPlayer(query: { player_id: string }): Promise<SiteEventRecord[]>
  listPendingBySite(query: { site_id: string }): Promise<SiteEventRecord[]>
  /** Event ids of the player's last resolved events at sites of that type, newest first. */
  listRecentEventIds(query: { player_id: string, site_type: string, limit: number }): Promise<string[]>
  /** A resolved event at a private site of that chain step (`story:site_visited:<chain>.<step>`). */
  hasResolvedChainStep(query: { player_id: string, chain_id: string, step: number }): Promise<boolean>
  countPending(): Promise<number>
}
