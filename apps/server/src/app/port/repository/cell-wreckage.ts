import {
  CellWreckage,
  Wreckage
} from '#core/wreckage/type'
import { Coordinates } from '#core/world/value/coordinates'

/** Wreckage storage of each cell (slice 048). A row exists only while one amount is above 0. */
export type CellWreckageRepository = {
  /** Locks the cell's row (`SELECT … FOR UPDATE`) in the current transaction; `null` when nothing is stored. */
  getForUpdate(query: { cell_id: string }): Promise<CellWreckage | null>
  /** Current storage of the listed cells, one query; cells without a row are left out. */
  listByCellIds(query: { cell_ids: string[] }): Promise<CellWreckage[]>
  /** Adds amounts to the cell's storage, inserting the row when missing. */
  add(params: { cell_id: string, amounts: Wreckage }): Promise<void>
  /** Writes the cell's amounts (inserted when missing); `visible` and `world_event_id` are kept. */
  save(params: { cell_id: string, amounts: Wreckage }): Promise<void>
  delete(query: { cell_id: string }): Promise<void>
  /** World event wreckage (slice 053), only on a cell without a row. */
  createVisible(params: { cell_id: string, world_event_id: string, amounts: Wreckage }): Promise<void>
  /** Removes a world event's row and the knowledge records of its cell (slice 053). */
  deleteByWorldEvent(query: { world_event_id: string }): Promise<void>
  /** Visible rows on cells the player explored, with their coordinates. */
  /** `include_hidden`: every wreckage on the explored cells, not only the visible ones (Ombres, slice 056). */
  listVisibleOnExplored(query: { player_id: string, include_hidden?: boolean }): Promise<(CellWreckage & { coordinates: Coordinates })[]>
}
