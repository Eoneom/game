import { getDatabase } from '#adapter/database/context'
import type { DB } from '#adapter/database/types'
import {
  fromTimestampRequired,
  toTimestampRequired,
} from '#adapter/database/repository/shared/time'
import type { FieldPostRepository } from '#app/port/repository/field-post'
import type {
  FieldPostKind,
  FieldPostStance,
} from '#core/troop/post/constant'
import type { FieldPost } from '#core/troop/post/entity'
import {
  Kysely,
  Selectable,
} from 'kysely'

const toPost = (row: Selectable<DB['field_post']>): FieldPost => ({
  id: row.id,
  player_id: row.player_id,
  cell_id: row.cell_id,
  coordinates: {
    x: row.x,
    y: row.y,
  },
  kind: row.kind as FieldPostKind,
  stance: row.stance as FieldPostStance,
  cargo: {
    plastic: Number(row.plastic),
    mushroom: Number(row.mushroom),
    plasma: Number(row.plasma),
    water: Number(row.water),
  },
  arrived_at: fromTimestampRequired(row.arrived_at),
  expires_at: fromTimestampRequired(row.expires_at),
})

/** Field posts (slices 064 / 068). */
export class PostgresFieldPostRepository implements FieldPostRepository {
  private get db(): Kysely<DB> {
    return getDatabase()
  }

  async findById(id: string): Promise<FieldPost | null> {
    const row = await this.db.selectFrom('field_post').selectAll().where('id', '=', id).executeTakeFirst()
    return row ? toPost(row) : null
  }

  async findByIdForUpdate(id: string): Promise<FieldPost | null> {
    const row = await this.db.selectFrom('field_post').selectAll().where('id', '=', id).forUpdate().executeTakeFirst()
    return row ? toPost(row) : null
  }

  async findOnCell({
    player_id,
    cell_id,
  }: { player_id: string, cell_id: string }): Promise<FieldPost | null> {
    const row = await this.db
      .selectFrom('field_post')
      .selectAll()
      .where('player_id', '=', player_id)
      .where('cell_id', '=', cell_id)
      .executeTakeFirst()
    return row ? toPost(row) : null
  }

  async listOnCell(cell_id: string): Promise<FieldPost[]> {
    const rows = await this.db.selectFrom('field_post').selectAll().where('cell_id', '=', cell_id).execute()
    return rows.map(toPost)
  }

  async listByPlayers(player_ids: string[]): Promise<FieldPost[]> {
    if (player_ids.length === 0) {
      return []
    }
    const rows = await this.db
      .selectFrom('field_post')
      .selectAll()
      .where('player_id', 'in', player_ids)
      .orderBy('arrived_at')
      .execute()
    return rows.map(toPost)
  }

  async listInBounds({
    min_x, max_x, min_y, max_y
  }: { min_x: number, max_x: number, min_y: number, max_y: number }): Promise<FieldPost[]> {
    const rows = await this.db
      .selectFrom('field_post')
      .selectAll()
      .where('x', '>=', min_x)
      .where('x', '<=', max_x)
      .where('y', '>=', min_y)
      .where('y', '<=', max_y)
      .execute()
    return rows.map(toPost)
  }

  async countByPlayer(player_id: string): Promise<number> {
    const result = await this.db
      .selectFrom('field_post')
      .select(({ fn }) => fn.countAll<number>().as('count'))
      .where('player_id', '=', player_id)
      .executeTakeFirstOrThrow()
    return Number(result.count)
  }

  async save(post: FieldPost): Promise<void> {
    const values = {
      id: post.id,
      player_id: post.player_id,
      cell_id: post.cell_id,
      x: post.coordinates.x,
      y: post.coordinates.y,
      kind: post.kind,
      stance: post.stance,
      plastic: post.cargo.plastic,
      mushroom: post.cargo.mushroom,
      plasma: post.cargo.plasma,
      water: post.cargo.water,
      arrived_at: toTimestampRequired(post.arrived_at),
      expires_at: toTimestampRequired(post.expires_at),
    }
    await this.db
      .insertInto('field_post')
      .values(values)
      .onConflict(oc => oc.column('id').doUpdateSet({
        kind: values.kind,
        stance: values.stance,
        plastic: values.plastic,
        mushroom: values.mushroom,
        plasma: values.plasma,
        water: values.water,
        arrived_at: values.arrived_at,
        expires_at: values.expires_at,
      }))
      .execute()
  }

  async delete(id: string): Promise<void> {
    await this.db.deleteFrom('field_post').where('id', '=', id).execute()
  }
}
