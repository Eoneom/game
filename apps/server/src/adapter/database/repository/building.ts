import { BuildingEntity } from '#core/building/entity'
import { BuildingRepository } from '#app/port/repository/building'
import { PostgreSQLGenericRepository } from '#adapter/database/repository/generic'
import { BuildingCode } from '#core/building/constant/code'
import { BuildingError } from '#core/building/error'
import { outsideLevelCapCodes } from '#core/building/constant/level-cap'
import type { DB } from '#adapter/database/types'
import {
  Insertable,
  Kysely,
  Selectable
} from 'kysely'

export class PostgresBuildingRepository
  extends PostgreSQLGenericRepository<'building', BuildingEntity>
  implements BuildingRepository {

  constructor(db: Kysely<DB>) {
    super(db, 'building', BuildingError.NOT_FOUND)
  }

  async getTotalLevels({ city_id }: { city_id: string }): Promise<number> {
    const result = await this.db
      .selectFrom('building')
      .select(({ fn }) => fn.sum<number>('level').as('total'))
      .where('city_id', '=', city_id)
      // The Enceinte (slice 029) and the Agrandissement (slice 074) are outside the city's building level cap.
      .where('code', 'not in', outsideLevelCapCodes())
      .executeTakeFirstOrThrow()

    return Number(result.total ?? 0)
  }

  async sumLevelsByCityIds(city_ids: string[]): Promise<{ city_id: string, total: number }[]> {
    if (city_ids.length === 0) {
      return []
    }
    const rows = await this.db
      .selectFrom('building')
      .select(({ fn }) => [
        'city_id',
        fn.sum<number>('level').as('total')
      ])
      .where('city_id', 'in', city_ids)
      .groupBy('city_id')
      .execute()

    return rows.map(row => ({
      city_id: row.city_id,
      total: Number(row.total ?? 0)
    }))
  }

  async getTotalLevelForPlayer({
    player_id,
    code
  }: { player_id: string, code: BuildingCode }): Promise<number> {
    const result = await this.db
      .selectFrom('building')
      .innerJoin('city', 'city.id', 'building.city_id')
      .select(({ fn }) => fn.sum<number>('building.level').as('total'))
      .where('city.player_id', '=', player_id)
      .where('building.code', '=', code)
      .executeTakeFirstOrThrow()

    return Number(result.total ?? 0)
  }

  async getMaxLevelsForPlayer({ player_id }: { player_id: string }): Promise<Partial<Record<BuildingCode, number>>> {
    const rows = await this.db
      .selectFrom('building')
      .innerJoin('city', 'city.id', 'building.city_id')
      .select(({ fn }) => [
        'building.code',
        fn.max<number>('building.level').as('level'),
      ])
      .where('city.player_id', '=', player_id)
      .groupBy('building.code')
      .execute()

    return Object.fromEntries(rows.map(row => [
      row.code,
      Number(row.level ?? 0),
    ]))
  }

  async listByCityIds(city_ids: string[]): Promise<BuildingEntity[]> {
    if (city_ids.length === 0) {
      return []
    }
    const rows = await this.db
      .selectFrom('building')
      .selectAll()
      .where('city_id', 'in', city_ids)
      .execute()
    return rows.map(row => this.buildFromRow(row))
  }

  async list({
    city_id,
    codes
  }: { city_id: string, codes?: BuildingCode[] }): Promise<BuildingEntity[]> {
    let query = this.db
      .selectFrom('building')
      .selectAll()
      .where('city_id', '=', city_id)

    if (codes && codes.length > 0) {
      query = query.where('code', 'in', codes)
    }

    const rows = await query.execute()
    return rows.map(row => this.buildFromRow(row))
  }

  async get(query: { city_id: string; code: BuildingCode }): Promise<BuildingEntity> {
    return this.getInCity(query)
  }

  async getById(id: string): Promise<BuildingEntity> {
    return this.findByIdOrThrow(id)
  }

  async getInCity({
    city_id,
    code
  }: { city_id: string, code: BuildingCode }): Promise<BuildingEntity> {
    const row = await this.db
      .selectFrom('building')
      .selectAll()
      .where('city_id', '=', city_id)
      .where('code', '=', code)
      .executeTakeFirst()

    if (!row) {
      throw new Error(BuildingError.NOT_FOUND)
    }

    return this.buildFromRow(row)
  }

  async getLevel({
    city_id,
    code
  }: { city_id: string; code: BuildingCode }): Promise<number> {
    const row = await this.db
      .selectFrom('building')
      .select('level')
      .where('city_id', '=', city_id)
      .where('code', '=', code)
      .executeTakeFirst()

    if (!row) {
      throw new Error(BuildingError.NOT_FOUND)
    }

    return row.level
  }

  protected buildFromRow(row: Selectable<DB['building']>): BuildingEntity {
    return BuildingEntity.create({
      id: row.id,
      code: row.code as BuildingCode,
      level: row.level,
      city_id: row.city_id
    })
  }

  protected toRow(entity: BuildingEntity): Insertable<DB['building']> {
    return {
      id: entity.id,
      city_id: entity.city_id,
      code: entity.code,
      level: entity.level
    }
  }
}
