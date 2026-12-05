import { CellEntity } from '#core/world/cell/entity'
import {
  CellImprovementRow,
  CellRepository
} from '#app/port/repository/cell'
import { PostgreSQLGenericRepository } from '#adapter/database/repository/generic'
import { WorldError } from '#core/world/error'
import { Coordinates } from '#core/world/value/coordinates'
import { Terrain } from '#core/world/value/terrain'
import { TERRAFORM_RESOURCES } from '#core/terraform/constant'
import { NO_IMPROVEMENT } from '#core/terraform/coefficient'
import type {
  CellImprovement,
  TerraformResource
} from '#core/terraform/type'
import type { DB } from '#adapter/database/types'
import {
  Insertable,
  Kysely,
  Selectable
} from 'kysely'

/** Rows per insert of a generated world: 11 columns, well under the 65 535 parameters of one statement. */
const INSERT_BATCH = 4000

const isTerraformResource = (value: string): value is TerraformResource => (TERRAFORM_RESOURCES as readonly string[]).includes(value)

/** `cell_improvement` rows (numeric, read as text) folded per cell (slice 060). */
const foldImprovements = (rows: { cell_id: string, resource: string, bonus: string | number }[]): Map<string, CellImprovement> => {
  const by_cell = new Map<string, CellImprovement>()
  for (const row of rows) {
    if (!isTerraformResource(row.resource)) {
      continue
    }
    const improvement = by_cell.get(row.cell_id) ?? { ...NO_IMPROVEMENT }
    improvement[row.resource] = Number(row.bonus)
    by_cell.set(row.cell_id, improvement)
  }
  return by_cell
}

/**
 * Cells with their **effective** coefficients (slice 060): base from the terrain + the cell's improvement, capped at
 * 3.5, so every reader of `resource_coefficient` / `solar_coefficient` gets the improved values; the base and the
 * bonus stay on the entity (`base_*`, `improvement`).
 */
export class PostgresCellRepository
  extends PostgreSQLGenericRepository<'cell', CellEntity>
  implements CellRepository {

  constructor(db: Kysely<DB>) {
    super(db, 'cell', WorldError.CELL_NOT_FOUND)
  }

  async findById(id: string): Promise<CellEntity | null> {
    const row = await this.db
      .selectFrom('cell')
      .selectAll()
      .where('id', '=', id)
      .executeTakeFirst()

    if (!row) {
      return null
    }

    return (await this.withImprovements([ row ]))[0] ?? null
  }

  async getById(id: string): Promise<CellEntity> {
    return this.findByIdOrThrow(id)
  }

  async listByIds(ids: string[]): Promise<CellEntity[]> {
    if (ids.length === 0) {
      return []
    }
    const rows = await this.db
      .selectFrom('cell')
      .selectAll()
      .where('id', 'in', ids)
      .execute()

    return this.withImprovements(rows)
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

    return (await this.withImprovements([ row ]))[0]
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
    const [
      rows,
      improvements,
    ] = await Promise.all([
      this.db
        .selectFrom('cell')
        .selectAll()
        .where('x', '>=', min_x)
        .where('x', '<=', max_x)
        .where('y', '>=', min_y)
        .where('y', '<=', max_y)
        .execute(),
      this.db
        .selectFrom('cell_improvement')
        .innerJoin('cell', 'cell.id', 'cell_improvement.cell_id')
        .select([
          'cell_improvement.cell_id',
          'cell_improvement.resource',
          'cell_improvement.bonus',
        ])
        .where('cell.x', '>=', min_x)
        .where('cell.x', '<=', max_x)
        .where('cell.y', '>=', min_y)
        .where('cell.y', '<=', max_y)
        .execute(),
    ])
    const by_cell = foldImprovements(improvements)

    return rows.map(row => this.buildFromRow(row, by_cell.get(row.id)))
  }

  async getImprovement(cell_id: string): Promise<CellImprovement> {
    const rows = await this.db
      .selectFrom('cell_improvement')
      .select([
        'cell_id',
        'resource',
        'bonus',
      ])
      .where('cell_id', '=', cell_id)
      .execute()

    return foldImprovements(rows).get(cell_id) ?? { ...NO_IMPROVEMENT }
  }

  async listImprovements(): Promise<CellImprovementRow[]> {
    const rows = await this.db
      .selectFrom('cell_improvement')
      .select([
        'cell_id',
        'resource',
        'bonus',
      ])
      .where('bonus', '>', '0')
      .execute()

    return [ ...foldImprovements(rows).entries() ].map(([
      cell_id,
      improvement,
    ]) => ({
      cell_id,
      improvement,
    }))
  }

  async saveImprovement({
    cell_id,
    resource,
    bonus,
    at,
  }: {
    cell_id: string
    resource: TerraformResource
    bonus: number
    at: number
  }): Promise<void> {
    await this.db
      .insertInto('cell_improvement')
      .values({
        cell_id,
        resource,
        bonus: bonus.toFixed(2),
        updated_at: new Date(at),
      })
      .onConflict(oc => oc.columns([
        'cell_id',
        'resource',
      ]).doUpdateSet({
        bonus: bonus.toFixed(2),
        updated_at: new Date(at),
      }))
      .execute()
  }

  private async withImprovements(rows: Selectable<DB['cell']>[]): Promise<CellEntity[]> {
    if (rows.length === 0) {
      return []
    }
    const improvements = await this.db
      .selectFrom('cell_improvement')
      .select([
        'cell_id',
        'resource',
        'bonus',
      ])
      .where('cell_id', 'in', rows.map(row => row.id))
      .execute()
    const by_cell = foldImprovements(improvements)

    return rows.map(row => this.buildFromRow(row, by_cell.get(row.id)))
  }

  protected buildFromRow(row: Selectable<DB['cell']>, improvement?: CellImprovement): CellEntity {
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
      solar_coefficient: row.solar_coefficient,
      improvement,
    })
  }

  /** Base coefficients only: the improvement lives in `cell_improvement`. */
  protected toRow(entity: CellEntity): Insertable<DB['cell']> {
    return {
      id: entity.id,
      x: entity.coordinates.x,
      y: entity.coordinates.y,
      terrain: entity.terrain,
      altitude: entity.altitude,
      features: entity.features,
      plastic_coefficient: entity.base_resource_coefficient.plastic,
      mushroom_coefficient: entity.base_resource_coefficient.mushroom,
      water_coefficient: entity.base_resource_coefficient.water,
      solar_coefficient: entity.base_solar_coefficient
    }
  }
}
