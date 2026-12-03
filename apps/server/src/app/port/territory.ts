import type {
  TerritoryCellWithSeat,
  TerritoryLocationKind,
} from '#core/territory/type'
import type { MovementEntity } from '#core/troop/movement/entity'
import type { FieldPost } from '#core/troop/post/entity'
import type { Coordinates } from '#core/world/value/coordinates'

/** A cell by its coordinates or its id (the adapter resolves the other). */
export type TerritoryCellRef = { coordinates: Coordinates } | { cell_id: string }

/**
 * What earlier slices ask the territory of slice 065: claims on cells, the building ban, the settlement hooks and
 * the passage scheduling. Specs that do not test territory bind a neutral adapter: nothing is ever claimed.
 */
export interface TerritoryPort {
  /** The claims on these cells, keyed `x:y`, with the seat of each claimant (one query). */
  claimsAt(cells: Coordinates[]): Promise<Map<string, TerritoryCellWithSeat>>
  /** Every claimed cell in the bounds (the AI snapshot). */
  claimsInBounds(bounds: { min_x: number, max_x: number, min_y: number, max_y: number }): Promise<TerritoryCellWithSeat[]>
  /**
   * `territory:cell-claimed` when the cell lies in another player's territory (§2). With `lock`, the territory
   * advisory lock is taken first (on arrival, « Rendre permanent » and settling). With `allow_own_settlement`, a
   * cell holding one of the player's own cities or outposts passes (a `base` stationing troops there).
   */
  assertMaySettle(args: { player_id: string, cell: TerritoryCellRef, lock?: boolean, allow_own_settlement?: boolean }): Promise<void>
  /**
   * A city or permanent outpost of that kind appeared or disappeared on the cell (already written): the cells of its
   * radius are recomputed in the caller's transaction; the broadcast and passage reschedule follow the commit.
   */
  onSettlementChanged(args: { cell: TerritoryCellRef, kind: TerritoryLocationKind, at: number }): Promise<void>
  /** A city or permanent outpost changed hands (024): its rows go to the new owner, nothing else moves. */
  onCaptured(args: { kind: TerritoryLocationKind, location_id: string, player_id: string, cell: TerritoryCellRef, at: number }): Promise<void>
  /** An `attack` or `spy` movement was created: passage jobs for the territories its path crosses (§4). */
  onHostileMovementCreated(args: { movement: MovementEntity, at: number }): Promise<void>
  /**
   * Slice 068 §4.4: a post appeared on the cell (already written). When the cell is claimed by another human player,
   * not an ally, they get a stationing alert after the commit, grouped per post owner.
   */
  onPostAppeared(args: { post: FieldPost, at: number }): Promise<void>
}

export const territoryKey = ({
  x, y,
}: Coordinates): string => `${x}:${y}`
