import { GenericRepository } from '#app/port/repository/generic'
import { CellEntity } from '#core/world/cell/entity'
import { Coordinates } from '#core/world/value/coordinates'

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
  getCell(query: { coordinates: Coordinates }): Promise<CellEntity>
}
