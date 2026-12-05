import { GenericRepository } from '#app/port/repository/generic'
import { CellEntity } from '#core/world/cell/entity'
import { Coordinates } from '#core/world/value/coordinates'
import type {
  CellImprovement,
  TerraformResource,
} from '#core/terraform/type'

/** An improved cell (slice 060). */
export type CellImprovementRow = {
  cell_id: string
  improvement: CellImprovement
}

export type CellRepository = GenericRepository<CellEntity> & {
  isInitialized(): Promise<boolean>
  /** Bulk insert of a generated world (slice 055 §10), in batches. */
  createMany(cells: CellEntity[]): Promise<void>

  getByBounds(query: {
    min_x: number
    max_x: number
    min_y: number
    max_y: number
  }): Promise<CellEntity[]>
  getById(id: string): Promise<CellEntity>
  /** These cells with their effective coefficients, in two queries whatever their number (slice 072); missing ids are left out. */
  listByIds(ids: string[]): Promise<CellEntity[]>
  getCell(query: { coordinates: Coordinates }): Promise<CellEntity>

  /** Bonus per resource of one cell, zeros when never improved (slice 060). */
  getImprovement(cell_id: string): Promise<CellImprovement>
  /** Every improved cell (a few hundred at most: settled cells only). */
  listImprovements(): Promise<CellImprovementRow[]>
  /** Writes the new bonus of one resource of a cell. */
  saveImprovement(args: { cell_id: string, resource: TerraformResource, bonus: number, at: number }): Promise<void>
}
