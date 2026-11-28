import { getDatabase } from '#adapter/database/context'
import type { DB } from '#adapter/database/types'
import { CellWreckageRepository } from '#app/port/repository/cell-wreckage'
import {
  CellWreckage,
  Wreckage
} from '#core/wreckage/type'
import { Coordinates } from '#core/world/value/coordinates'
import {
  Kysely,
  Selectable,
  sql
} from 'kysely'

type CellWreckageRow = Pick<Selectable<DB['cell_wreckage']>, 'cell_id' | 'plastic' | 'mushroom' | 'plasma' | 'visible' | 'world_event_id'>

const toEntity = (row: CellWreckageRow): CellWreckage => ({
  cell_id: row.cell_id,
  plastic: row.plastic,
  mushroom: row.mushroom,
  plasma: row.plasma,
  visible: row.visible,
  world_event_id: row.world_event_id,
})

const COLUMNS = [
  'cell_wreckage.cell_id',
  'cell_wreckage.plastic',
  'cell_wreckage.mushroom',
  'cell_wreckage.plasma',
  'cell_wreckage.visible',
  'cell_wreckage.world_event_id',
] as const

export class PostgresCellWreckageRepository implements CellWreckageRepository {
  private get db(): Kysely<DB> {
    return getDatabase()
  }

  async getForUpdate({ cell_id }: { cell_id: string }): Promise<CellWreckage | null> {
    const row = await this.db
      .selectFrom('cell_wreckage')
      .select(COLUMNS)
      .where('cell_id', '=', cell_id)
      .forUpdate()
      .executeTakeFirst()
    return row ? toEntity(row) : null
  }

  async listByCellIds({ cell_ids }: { cell_ids: string[] }): Promise<CellWreckage[]> {
    if (cell_ids.length === 0) {
      return []
    }
    const rows = await this.db
      .selectFrom('cell_wreckage')
      .select(COLUMNS)
      .where('cell_id', 'in', cell_ids)
      .execute()
    return rows.map(toEntity)
  }

  async add({
    cell_id,
    amounts,
  }: {
    cell_id: string
    amounts: Wreckage
  }): Promise<void> {
    await this.db
      .insertInto('cell_wreckage')
      .values({
        cell_id,
        plastic: amounts.plastic,
        mushroom: amounts.mushroom,
        plasma: amounts.plasma,
      })
      .onConflict(oc => oc.column('cell_id').doUpdateSet({
        plastic: sql<number>`cell_wreckage.plastic + excluded.plastic`,
        mushroom: sql<number>`cell_wreckage.mushroom + excluded.mushroom`,
        plasma: sql<number>`cell_wreckage.plasma + excluded.plasma`,
        updated_at: sql<Date>`now()`,
      }))
      .execute()
  }

  async save({
    cell_id,
    amounts,
  }: {
    cell_id: string
    amounts: Wreckage
  }): Promise<void> {
    await this.db
      .insertInto('cell_wreckage')
      .values({
        cell_id,
        plastic: amounts.plastic,
        mushroom: amounts.mushroom,
        plasma: amounts.plasma,
      })
      .onConflict(oc => oc.column('cell_id').doUpdateSet({
        plastic: amounts.plastic,
        mushroom: amounts.mushroom,
        plasma: amounts.plasma,
        updated_at: sql<Date>`now()`,
      }))
      .execute()
  }

  async delete({ cell_id }: { cell_id: string }): Promise<void> {
    await this.db
      .deleteFrom('cell_wreckage')
      .where('cell_id', '=', cell_id)
      .execute()
  }

  async createVisible({
    cell_id,
    world_event_id,
    amounts,
  }: {
    cell_id: string
    world_event_id: string
    amounts: Wreckage
  }): Promise<void> {
    await this.db
      .insertInto('cell_wreckage')
      .values({
        cell_id,
        plastic: amounts.plastic,
        mushroom: amounts.mushroom,
        plasma: amounts.plasma,
        visible: true,
        world_event_id,
      })
      .execute()
  }

  /** One statement: the event's rows, then the knowledge records of their cells. */
  async deleteByWorldEvent({ world_event_id }: { world_event_id: string }): Promise<void> {
    await this.db
      .with('deleted', db => db
        .deleteFrom('cell_wreckage')
        .where('world_event_id', '=', world_event_id)
        .returning('cell_id'))
      .deleteFrom('wreckage_knowledge')
      .where('cell_id', 'in', eb => eb.selectFrom('deleted').select('deleted.cell_id'))
      .execute()
  }

  async listVisibleOnExplored({
    player_id,
    include_hidden = false,
  }: { player_id: string, include_hidden?: boolean }): Promise<(CellWreckage & { coordinates: Coordinates })[]> {
    let query = this.db
      .selectFrom('cell_wreckage')
      .innerJoin('cell', 'cell.id', 'cell_wreckage.cell_id')
      .innerJoin('exploration_cell', 'exploration_cell.cell_id', 'cell_wreckage.cell_id')
      .innerJoin('exploration', 'exploration.id', 'exploration_cell.exploration_id')
      .select([
        ...COLUMNS,
        'cell.x',
        'cell.y',
      ])
      .where('exploration.player_id', '=', player_id)
    if (!include_hidden) {
      query = query.where('cell_wreckage.visible', '=', true)
    }
    const rows = await query.execute()
    return rows.map(row => ({
      ...toEntity(row),
      coordinates: {
        x: row.x,
        y: row.y,
      },
    }))
  }
}
