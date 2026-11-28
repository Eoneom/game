import type { Site } from '#core/site/type'

/** Sites of interest and their visits (slice 049). */
export type SiteRepository = {
  create(site: Site): Promise<void>
  getById(id: string): Promise<Site | null>
  /** Locks the row (`SELECT … FOR UPDATE`) in the current transaction. */
  getForUpdate(id: string): Promise<Site | null>
  /** Every row, depleted and expired ones included (spawner occupancy, admin). */
  listAll(): Promise<Site[]>
  /** Public sites neither depleted nor expired at `at`. */
  listActivePublic(query: { at: number }): Promise<Site[]>
  /** Active public and surfacing sites, plus the player's private ones. */
  listVisible(query: { player_id: string, at: number }): Promise<Site[]>
  listOnCell(query: { cell_id: string }): Promise<Site[]>
  /** Writes `visits_left`, `depleted_at`, `expires_at` and the position. */
  update(site: Site): Promise<void>
  delete(id: string): Promise<void>
  /** Deletes public sites depleted or expired before `before`; returns how many. */
  deleteStalePublic(query: { before: number }): Promise<number>
  /** The open private site of a chain for a player (at most one). */
  findPrivate(query: { player_id: string, chain_id: string }): Promise<Site | null>
  hasVisited(query: { site_id: string, player_id: string }): Promise<boolean>
  addVisit(params: { site_id: string, player_id: string, at: number }): Promise<void>
  /** The listed sites the player already visited. */
  listVisitedSiteIds(query: { player_id: string, site_ids: string[] }): Promise<string[]>
  /** Any visit of a public site of that type (rows of deleted sites are gone). */
  hasVisitedType(query: { player_id: string, type: string }): Promise<boolean>
}
