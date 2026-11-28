import { WreckageKnowledge } from '#core/wreckage/type'
import { Coordinates } from '#core/world/value/coordinates'

/** What each player last saw on a cell (slice 048): one row per (player, cell), a snapshot. */
export type WreckageKnowledgeRepository = {
  /** Upsert on `(player_id, cell_id)`. */
  upsertMany(rows: WreckageKnowledge[]): Promise<void>
  deleteMany(keys: { player_id: string, cell_id: string }[]): Promise<void>
  deleteByCell(query: { cell_id: string }): Promise<void>
  listByPlayer(query: { player_id: string }): Promise<(WreckageKnowledge & { coordinates: Coordinates })[]>
}
