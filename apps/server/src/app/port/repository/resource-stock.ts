import { GenericRepository } from '#app/port/repository/generic'
import { ResourceStockEntity } from '#core/resources/resource-stock/entity'
import type { Resource } from '#shared/resource'

/** What one gathering pulse adds to one stock (slice 006, gathering precision fix). */
export interface GatheredCredit {
  stock_id: string
  /** Whole units the pulse gathered, after tribute: the pulse's new amounts minus the amounts it read, each ≥ 0. */
  gathered: Resource
  /** Plastic and mushroom stop here (whole units); a stock already above is never lowered. */
  capacity: {
    plastic: number
    mushroom: number
  }
  /** The pulse's new gathering clocks, written as they are. */
  last_plastic_gather: number
  last_mushroom_gather: number
  last_plasma_gather: number
  last_water_gather: number
}

/** Whole mushroom units the upkeep takes from one stock (slice 077). */
export interface MushroomDebit {
  stock_id: string
  amount: number
}

export type ResourceStockRepository = GenericRepository<ResourceStockEntity> & {
  getByCellId({ cell_id }: { cell_id: string }): Promise<ResourceStockEntity>
  /** The stocks of these cells in one query (slice 072); cells without a stock are left out. */
  listByCellIds(cell_ids: string[]): Promise<ResourceStockEntity[]>
  /**
   * Adds what a gathering pulse gathered to the stocks **as they are when written**, not as the pulse read them, and
   * sets the pulse's clocks, in one `UPDATE … FROM (VALUES …)` per batch (slice 072). A spend committed between the
   * pulse's read and its write is kept.
   */
  creditGathered(credits: GatheredCredit[]): Promise<void>
  /**
   * Troop upkeep (slice 077 §2.3): subtracts whole mushroom units from the stocks **as they are when written**, never
   * below 0, clocks untouched, in one `UPDATE … FROM (VALUES …)` per 5,000 stocks. A spend committed meanwhile is kept.
   */
  debitMushroom(debits: MushroomDebit[]): Promise<void>
  ensureWorldStockForCell({ cell_id }: { cell_id: string }): Promise<void>
  /** Bulk insert of the stocks of a generated world (slice 055 §10), in batches. */
  createMany(stocks: ResourceStockEntity[]): Promise<void>
}
