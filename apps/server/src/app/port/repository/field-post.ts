import type { FieldPost } from '#core/troop/post/entity'
import type { Coordinates } from '#core/world/value/coordinates'

type Bounds = { min_x: number, max_x: number, min_y: number, max_y: number }

/** `field_post` rows (slices 064 / 068). */
export interface FieldPostRepository {
  findById(id: string): Promise<FieldPost | null>
  /** Locks the row for the rest of the transaction. */
  findByIdForUpdate(id: string): Promise<FieldPost | null>
  findOnCell(args: { player_id: string, cell_id: string }): Promise<FieldPost | null>
  listOnCell(cell_id: string): Promise<FieldPost[]>
  listByPlayers(player_ids: string[]): Promise<FieldPost[]>
  listInBounds(bounds: Bounds): Promise<FieldPost[]>
  /** Every post on any of the cells, in one query (stationing alerts, slice 068 §4.4). */
  listAt(cells: Coordinates[]): Promise<FieldPost[]>
  /** `ambush` posts on any of the cells, in one query (slice 068 §7.2). */
  listAmbushesAt(cells: Coordinates[]): Promise<FieldPost[]>
  /** `intercept` posts waiting for this movement (slice 068 §6). */
  listInterceptingFor(movement_id: string): Promise<FieldPost[]>
  /** `intercept` posts of any player waiting for one of the player's movements (« Entrants », slice 068 §6.3). */
  listInterceptPostsAimedAt(player_id: string): Promise<FieldPost[]>
  countByPlayer(player_id: string): Promise<number>
  /** Insert or update by id. */
  save(post: FieldPost): Promise<void>
  delete(id: string): Promise<void>
}
