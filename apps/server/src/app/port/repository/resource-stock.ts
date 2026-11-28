import { GenericRepository } from '#app/port/repository/generic'
import { ResourceStockEntity } from '#core/resources/resource-stock/entity'

export type ResourceStockRepository = GenericRepository<ResourceStockEntity> & {
  getByCellId({ cell_id }: { cell_id: string }): Promise<ResourceStockEntity>
  ensureWorldStockForCell({ cell_id }: { cell_id: string }): Promise<void>
  /** Bulk insert of the stocks of a generated world (slice 055 §10), in batches. */
  createMany(stocks: ResourceStockEntity[]): Promise<void>
}
