import type { FieldPost } from '#core/troop/post/entity'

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
  countByPlayer(player_id: string): Promise<number>
  /** Insert or update by id. */
  save(post: FieldPost): Promise<void>
  delete(id: string): Promise<void>
}
