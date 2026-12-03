/** Territory types (slice 065). Relative imports only: re-exported by the API client. */
import type { FactionCode } from '../faction/constant/code'
import type { Coordinates } from '../world/value/coordinates'

/** What claims a cell: a city or a permanent outpost (slice 065 §1). */
export type TerritoryLocationKind = 'city' | 'outpost'

/** A city or a permanent outpost taking part in the claim rule. Temporary camps never appear here. */
export interface TerritoryClaimant {
  kind: TerritoryLocationKind
  id: string
  player_id: string
  seat: Coordinates
  /** When it started claiming: the oldest claim keeps a cell covered by several settlements. */
  claimed_since: number
}

/** One row of `territory_cell`. */
export interface TerritoryCell {
  x: number
  y: number
  player_id: string
  location_kind: TerritoryLocationKind
  location_id: string
  /** The claimant's `claimed_since`. */
  claimed_at: number
}

/** A claimed cell with the seat of the settlement claiming it (visibility follows the settlement, slice 065 §8). */
export type TerritoryCellWithSeat = TerritoryCell & { seat: Coordinates }

/** Hostile actions that raise passage alerts (slice 065 §4). */
export type PassageAction = 'attack' | 'spy'

export interface TerritoryPassage {
  movement_id: string
  action: PassageAction
  entry_at: number
}

/** The moving player, as the alert shows them. */
export interface PassageMover {
  id: string
  name: string
  alliance_tag: string | null
  faction_code: FactionCode
}

/** `report_territory_passage.metadata_json`: the mover and the passages, nothing else. */
export interface ReportTerritoryPassageMetadata {
  mover: PassageMover
  passages: TerritoryPassage[]
}

/** One post of a stationing alert (slice 068 §4.4): the cell and when it appeared. */
export interface TerritoryPostEntry {
  post_id: string
  x: number
  y: number
  at: number
}

/** `report_territory_post.metadata_json` (slice 068 §10): the post owner and the posts, nothing else. */
export interface ReportTerritoryPostMetadata {
  post_owner: PassageMover
  posts: TerritoryPostEntry[]
}

/** Why a `base` came back (`report_rebase`, slice 065 §5). */
export type RebaseReason = 'outpost_limit' | 'territory_claimed'
