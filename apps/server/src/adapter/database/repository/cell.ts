import { CellEntity } from '#core/world/cell/entity'
import { CellRepository } from '#app/port/repository/cell'
import { PostgreSQLGenericRepository } from '#adapter/database/repository/generic'
import { WorldError } from '#core/world/error'
import { Coordinates } from '#core/world/value/coordinates'
import { Terrain } from '#core/world/value/terrain'
import type { DB } from '#adapter/database/types'
import {
  Insertable,
  Kysely,
  Selectable
} from 'kysely'

/** Rows per insert of a generated world: 11 columns, well under the 65 535 parameters of one statement. */
const INSERT_BATCH = 4000

export class PostgresCellRepository
  extends PostgreSQLGenericRepository<'cell', CellEntity>
  implements CellRepository {

  constructor(db: Kysely<DB>) {
    super(db, 'cell', WorldError.CELL_NOT_FOUND)
  }

  async getById(id: string): Promise<CellEntity> {
    return this.findByIdOrThrow(id)
  }

  async getCell({ coordinates }: { coordinates: Coordinates }): Promise<CellEntity> {
    const row = await this.db
      .selectFrom('cell')
      .selectAll()
      .where('x', '=', coordinates.x)
      .where('y', '=', coordinates.y)
      .executeTakeFirst()

    if (!row) {
      throw new Error(WorldError.CELL_NOT_FOUND)
    }

    return this.buildFromRow(row)
  }

  async isInitialized(): Promise<boolean> {
    const row = await this.db
      .selectFrom('cell')
      .select('id')
      .executeTakeFirst()

    return Boolean(row)
  }

  async createMany(cells: CellEntity[]): Promise<void> {
    for (let start = 0; start < cells.length; start += INSERT_BATCH) {
      await this.db
        .insertInto('cell')
        .values(cells.slice(start, start + INSERT_BATCH).map(cell => this.toRow(cell)))
        .execute()
    }
  }

  async getByBounds({
    min_x,
    max_x,
    min_y,
    max_y
  }: {
    min_x: number
    max_x: number
    min_y: number
    max_y: number
  }): Promise<CellEntity[]> {
    const rows = await this.db
      .selectFrom('cell')
      .selectAll()
      .where('x', '>=', min_x)
      .where('x', '<=', max_x)
      .where('y', '>=', min_y)
      .where('y', '<=', max_y)
      .execute()

    return rows.map(row => this.buildFromRow(row))
  }

  protected buildFromRow(row: Selectable<DB['cell']>): CellEntity {
    return CellEntity.create({
      id: row.id,
      coordinates: {
        x: row.x,
        y: row.y
      },
      terrain: row.terrain as Terrain,
      altitude: row.altitude,
      features: row.features,
      resource_coefficient: {
        plastic: row.plastic_coefficient,
        mushroom: row.mushroom_coefficient,
        plasma: 1,
        water: row.water_coefficient
      },
      solar_coefficient: row.solar_coefficient
    })
  }

  protected toRow(entity: CellEntity): Insertable<DB['cell']> {
    return {
      id: entity.id,
      x: entity.coordinates.x,
      y: entity.coordinates.y,
      terrain: entity.terrain,
      altitude: entity.altitude,
      features: entity.features,
      plastic_coefficient: entity.resource_coefficient.plastic,
      mushroom_coefficient: entity.resource_coefficient.mushroom,
      water_coefficient: entity.resource_coefficient.water,
      solar_coefficient: entity.solar_coefficient
    }
  }
}
