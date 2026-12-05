import { TroopEntity } from '#core/troop/entity'
import { TroopRepository } from '#app/port/repository/troop'
import { PostgreSQLGenericRepository } from '#adapter/database/repository/generic'
import { TroopCode } from '#core/troop/constant/code'
import { TroopError } from '#core/troop/error'
import type { DB } from '#adapter/database/types'
import {
  Insertable,
  Kysely,
  Selectable
} from 'kysely'

export class PostgresTroopRepository
  extends PostgreSQLGenericRepository<'troop', TroopEntity>
  implements TroopRepository {

  constructor(db: Kysely<DB>) {
    super(db, 'troop', TroopError.NOT_FOUND)
  }

  async getById(id: string): Promise<TroopEntity> {
    return this.findByIdOrThrow(id)
  }

  async listByMovement({ movement_id }: { movement_id: string }): Promise<TroopEntity[]> {
    const rows = await this.db
      .selectFrom('troop')
      .selectAll()
      .where('movement_id', '=', movement_id)
      .execute()

    return rows.map(row => this.buildFromRow(row))
  }

  async sumCountsByCodeForPlayer({ player_id }: { player_id: string }): Promise<Partial<Record<TroopCode, number>>> {
    const rows = await this.db
      .selectFrom('troop')
      .select(({ fn }) => [
        'code',
        fn.sum<number>('count').as('total'),
      ])
      .where('player_id', '=', player_id)
      .where('count', '>', 0)
      .groupBy('code')
      .execute()

    return Object.fromEntries(rows.map(row => [
      row.code,
      Number(row.total ?? 0),
    ]))
  }

  async listByMovementIds({ movement_ids }: { movement_ids: string[] }): Promise<TroopEntity[]> {
    if (movement_ids.length === 0) {
      return []
    }

    const rows = await this.db
      .selectFrom('troop')
      .selectAll()
      .where('movement_id', 'in', movement_ids)
      .execute()

    return rows.map(row => this.buildFromRow(row))
  }

  async listAllInCell({ cell_id }: { cell_id: string }): Promise<TroopEntity[]> {
    const rows = await this.db
      .selectFrom('troop')
      .selectAll()
      .where('cell_id', '=', cell_id)
      .execute()

    return rows.map(row => this.buildFromRow(row))
  }

  async listInCell({
    cell_id,
    player_id
  }: { cell_id: string; player_id: string }): Promise<TroopEntity[]> {
    const rows = await this.db
      .selectFrom('troop')
      .selectAll()
      .where('cell_id', '=', cell_id)
      .where('player_id', '=', player_id)
      .execute()

    return rows.map(row => this.buildFromRow(row))
  }

  async listByCellIds(cell_ids: string[]): Promise<TroopEntity[]> {
    if (cell_ids.length === 0) {
      return []
    }
    const rows = await this.db
      .selectFrom('troop')
      .selectAll()
      .where('cell_id', 'in', cell_ids)
      .execute()

    return rows.map(row => this.buildFromRow(row))
  }

  async getInCell({
    cell_id,
    player_id,
    code
  }: { cell_id: string; player_id: string; code: TroopCode }): Promise<TroopEntity> {
    const row = await this.db
      .selectFrom('troop')
      .selectAll()
      .where('cell_id', '=', cell_id)
      .where('player_id', '=', player_id)
      .where('code', '=', code)
      .executeTakeFirst()

    if (!row) {
      throw new Error(TroopError.NOT_FOUND)
    }

    return this.buildFromRow(row)
  }

  async listReinforcementsInCell({
    cell_id,
    host_player_id
  }: { cell_id: string; host_player_id: string }): Promise<TroopEntity[]> {
    const rows = await this.db
      .selectFrom('troop')
      .selectAll()
      .where('cell_id', '=', cell_id)
      .where('player_id', '!=', host_player_id)
      .where('movement_id', 'is', null)
      .where('count', '>', 0)
      .execute()

    return rows.map(row => this.buildFromRow(row))
  }

  async listStationedAbroad({ player_id }: { player_id: string }): Promise<TroopEntity[]> {
    const rows = await this.db
      .selectFrom('troop')
      .innerJoin('city', 'city.cell_id', 'troop.cell_id')
      .selectAll('troop')
      .where('troop.player_id', '=', player_id)
      .where('city.player_id', '!=', player_id)
      .where('troop.movement_id', 'is', null)
      .where('troop.count', '>', 0)
      .execute()

    return rows.map(row => this.buildFromRow(row))
  }

  async listFieldStacks(): Promise<(TroopEntity & { coordinates: { x: number, y: number } })[]> {
    const rows = await this.db
      .selectFrom('troop')
      .innerJoin('cell', 'cell.id', 'troop.cell_id')
      .selectAll('troop')
      .select([
        'cell.x as cell_x',
        'cell.y as cell_y',
      ])
      .where('troop.movement_id', 'is', null)
      .where('troop.count', '>', 0)
      .where(({
        not, exists, selectFrom,
      }) => not(exists(selectFrom('city').select('city.id').whereRef('city.cell_id', '=', 'troop.cell_id'))))
      .where(({
        not, exists, selectFrom,
      }) => not(exists(selectFrom('outpost').select('outpost.id').whereRef('outpost.cell_id', '=', 'troop.cell_id'))))
      .execute()

    return rows.map(row => Object.assign(this.buildFromRow(row), {
      coordinates: {
        x: row.cell_x,
        y: row.cell_y,
      },
    }))
  }

  protected buildFromRow(row: Selectable<DB['troop']>): TroopEntity {
    return TroopEntity.create({
      id: row.id,
      player_id: row.player_id,
      cell_id: row.cell_id,
      code: row.code as TroopCode,
      count: row.count,
      movement_id: row.movement_id
    })
  }

  protected toRow(entity: TroopEntity): Insertable<DB['troop']> {
    return {
      id: entity.id,
      code: entity.code,
      player_id: entity.player_id,
      cell_id: entity.cell_id,
      count: entity.count,
      movement_id: entity.movement_id
    }
  }
}
