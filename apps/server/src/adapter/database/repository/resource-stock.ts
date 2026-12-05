import { ResourceStockRepository } from '#app/port/repository/resource-stock'
import { PostgreSQLGenericRepository } from '#adapter/database/repository/generic'
import { ResourceStockEntity } from '#core/resources/resource-stock/entity'
import { ResourceStockError } from '#core/resources/resource-stock/error'
import { now } from '#shared/time'
import type { DB } from '#adapter/database/types'
import {
  Insertable,
  Kysely,
  Selectable,
  sql
} from 'kysely'
import {
  fromTimestampRequired,
  toTimestampRequired
} from '#adapter/database/repository/shared/time'

/** Rows per insert of a generated world's stocks (slice 055 §10). */
const INSERT_BATCH = 4000

/** Rows per bulk update: 9 parameters each, well under the 65 535 parameters of one statement. */
const UPDATE_BATCH = 5000

export class PostgresResourceStockRepository
  extends PostgreSQLGenericRepository<'resource_stock', ResourceStockEntity>
  implements ResourceStockRepository {

  constructor(db: Kysely<DB>) {
    super(db, 'resource_stock', ResourceStockError.NOT_FOUND)
  }

  async getByCellId({ cell_id }: { cell_id: string }): Promise<ResourceStockEntity> {
    const row = await this.db
      .selectFrom('resource_stock')
      .selectAll()
      .where('cell_id', '=', cell_id)
      .executeTakeFirst()

    if (!row) {
      throw new Error(ResourceStockError.NOT_FOUND)
    }

    return this.buildFromRow(row)
  }

  async listByCellIds(cell_ids: string[]): Promise<ResourceStockEntity[]> {
    if (cell_ids.length === 0) {
      return []
    }
    const rows = await this.db
      .selectFrom('resource_stock')
      .selectAll()
      .where('cell_id', 'in', cell_ids)
      .execute()

    return rows.map(row => this.buildFromRow(row))
  }

  /**
   * One `UPDATE … FROM (VALUES …)` per 5,000 stocks (slice 072 §4.2). Amounts are sent as `double precision`: the
   * `integer` columns keep them rounded, as an assignment from a float does.
   */
  async updateMany(stocks: ResourceStockEntity[]): Promise<void> {
    for (let start = 0; start < stocks.length; start += UPDATE_BATCH) {
      const values = sql.join(stocks.slice(start, start + UPDATE_BATCH).map(stock => sql`(${stock.id}::uuid, ${stock.plastic}::double precision, ${stock.mushroom}::double precision, ${stock.plasma}::double precision, ${stock.water}::double precision, ${toTimestampRequired(stock.last_plastic_gather)}::timestamptz, ${toTimestampRequired(stock.last_mushroom_gather)}::timestamptz, ${toTimestampRequired(stock.last_plasma_gather)}::timestamptz, ${toTimestampRequired(stock.last_water_gather)}::timestamptz)`))
      await sql`update resource_stock as stock set
        plastic = gathered.plastic,
        mushroom = gathered.mushroom,
        plasma = gathered.plasma,
        water = gathered.water,
        last_plastic_gather = gathered.last_plastic_gather,
        last_mushroom_gather = gathered.last_mushroom_gather,
        last_plasma_gather = gathered.last_plasma_gather,
        last_water_gather = gathered.last_water_gather
      from (values ${values}) as gathered (id, plastic, mushroom, plasma, water, last_plastic_gather, last_mushroom_gather, last_plasma_gather, last_water_gather)
      where stock.id = gathered.id`.execute(this.db)
    }
  }

  async ensureWorldStockForCell({ cell_id }: { cell_id: string }): Promise<void> {
    const existing = await this.db
      .selectFrom('resource_stock')
      .select('id')
      .where('cell_id', '=', cell_id)
      .executeTakeFirst()

    if (existing) {
      return
    }

    const stock = ResourceStockEntity.initForWorldCell({
      cell_id,
      gather_at: now()
    })
    const without_id = { ...this.toRow(stock) }
    delete without_id.id

    await this.db
      .insertInto('resource_stock')
      .values(without_id)
      .execute()
  }

  async createMany(stocks: ResourceStockEntity[]): Promise<void> {
    for (let start = 0; start < stocks.length; start += INSERT_BATCH) {
      await this.db
        .insertInto('resource_stock')
        .values(stocks.slice(start, start + INSERT_BATCH).map(stock => this.toRow(stock)))
        .execute()
    }
  }

  protected buildFromRow(row: Selectable<DB['resource_stock']>): ResourceStockEntity {
    return ResourceStockEntity.create({
      id: row.id,
      cell_id: row.cell_id,
      plastic: row.plastic,
      mushroom: row.mushroom,
      plasma: row.plasma,
      water: row.water,
      last_plastic_gather: fromTimestampRequired(row.last_plastic_gather),
      last_mushroom_gather: fromTimestampRequired(row.last_mushroom_gather),
      last_plasma_gather: fromTimestampRequired(row.last_plasma_gather),
      last_water_gather: fromTimestampRequired(row.last_water_gather)
    })
  }

  protected toRow(entity: ResourceStockEntity): Insertable<DB['resource_stock']> {
    return {
      id: entity.id,
      cell_id: entity.cell_id,
      plastic: entity.plastic,
      mushroom: entity.mushroom,
      plasma: entity.plasma,
      water: entity.water,
      last_plastic_gather: toTimestampRequired(entity.last_plastic_gather),
      last_mushroom_gather: toTimestampRequired(entity.last_mushroom_gather),
      last_plasma_gather: toTimestampRequired(entity.last_plasma_gather),
      last_water_gather: toTimestampRequired(entity.last_water_gather)
    }
  }
}
