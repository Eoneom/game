import type {
  RebaseReason,
  ReportTerritoryPassageMetadata,
  ReportTerritoryPostMetadata,
  TerritoryCell,
  TerritoryCellWithSeat,
  TerritoryClaimant,
} from '#core/territory/type'
import type { Coordinates } from '#core/world/value/coordinates'

type Bounds = { min_x: number, max_x: number, min_y: number, max_y: number }

/** A `territory_passage` report with its metadata (slice 065 §5). */
export interface PassageReportEntry {
  report_id: string
  player_id: string
  was_read: boolean
  recorded_at: number
  mover_player_id: string | null
  metadata: ReportTerritoryPassageMetadata
}

/** A `territory_post` report with its metadata (slice 068 §10). */
export interface TerritoryPostReportEntry {
  report_id: string
  player_id: string
  was_read: boolean
  recorded_at: number
  post_owner_player_id: string | null
  metadata: ReportTerritoryPostMetadata
}

/** Territory of slice 065: the claimed cells, the claimants they come from and the territory reports. */
export interface TerritoryRepository {
  /** Transaction-level advisory lock on the territory: two changes in the same area run one after the other. */
  lock(): Promise<void>
  /** Cities and permanent outposts (with a claim time) whose seat lies in the bounds. */
  listClaimants(bounds: Bounds): Promise<TerritoryClaimant[]>
  listAllClaimants(): Promise<TerritoryClaimant[]>
  /** Claimed cells in the bounds with the seat of the settlement claiming each. */
  listCellsInBounds(bounds: Bounds): Promise<TerritoryCellWithSeat[]>
  /** Claimed cells among these coordinates (one query). */
  listCellsAt(cells: Coordinates[]): Promise<TerritoryCellWithSeat[]>
  /** Replaces the rows of these cells by `rows` (cells without a row become free). */
  replaceCells(args: { cells: Coordinates[], rows: TerritoryCell[] }): Promise<void>
  /** Replaces the whole table. */
  replaceAll(rows: TerritoryCell[]): Promise<void>
  /** A capture: the rows of that settlement go to the new owner, nothing else moves. */
  reassignLocation(args: { location_kind: TerritoryCell['location_kind'], location_id: string, player_id: string }): Promise<number>
  countByPlayer(player_id: string): Promise<number>
  countByPlayers(player_ids: string[]): Promise<Map<string, number>>
  /** The boot build ran (`data_backfill` key `territory`). */
  isBuilt(): Promise<boolean>
  markBuilt(at: number): Promise<void>

  /** The metadata row of a `territory_passage` report already created. */
  savePassageReport(args: { report_id: string, mover_player_id: string, metadata: ReportTerritoryPassageMetadata }): Promise<void>
  /** The owner's latest unread passage report about this mover created at or after `since`, locked for update. */
  findGroupablePassageReport(args: { player_id: string, mover_player_id: string, since: number }): Promise<PassageReportEntry | null>
  updatePassageReport(args: { report_id: string, metadata: ReportTerritoryPassageMetadata }): Promise<void>
  getPassageReport(report_id: string): Promise<PassageReportEntry | null>
  /** Whether a passage report of the player already lists this movement. */
  hasPassageAlert(args: { player_id: string, movement_id: string }): Promise<boolean>

  /** Slice 068 §4.4: the metadata row of a `territory_post` report already created. */
  savePostReport(args: { report_id: string, post_owner_player_id: string, metadata: ReportTerritoryPostMetadata }): Promise<void>
  /** The owner's latest unread stationing report about this post owner created at or after `since`, locked. */
  findGroupablePostReport(args: { player_id: string, post_owner_player_id: string, since: number }): Promise<TerritoryPostReportEntry | null>
  updatePostReport(args: { report_id: string, metadata: ReportTerritoryPostMetadata }): Promise<void>
  getPostReport(report_id: string): Promise<TerritoryPostReportEntry | null>

  saveRebaseReason(args: { report_id: string, reason: RebaseReason, claimant_player_id: string | null }): Promise<void>
  getRebaseReason(report_id: string): Promise<{ reason: RebaseReason, claimant_player_id: string | null } | null>
}
