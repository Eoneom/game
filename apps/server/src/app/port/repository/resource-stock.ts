import { GenericRepository } from '#app/port/repository/generic'
import { ResourceStockEntity } from '#core/resources/resource-stock/entity'

export type ResourceStockRepository = GenericRepository<ResourceStockEntity> & {
  getByCellId({ cell_id }: { cell_id: string }): Promise<ResourceStockEntity>
  /** The stocks of these cells in one query (slice 072); cells without a stock are left out. */
  listByCellIds(cell_ids: string[]): Promise<ResourceStockEntity[]>
  /** Writes the amounts and gather times of these stocks in one `UPDATE … FROM (VALUES …)` (gathering pulse, slice 072). */
  updateMany(stocks: ResourceStockEntity[]): Promise<void>
  ensureWorldStockForCell({ cell_id }: { cell_id: string }): Promise<void>
  /** Bulk insert of the stocks of a generated world (slice 055 §10), in batches. */
  createMany(stocks: ResourceStockEntity[]): Promise<void>
}
