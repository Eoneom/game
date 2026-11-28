import { getDatabase } from '#adapter/database/context'
import {
  fromTimestampRequired,
  toTimestampRequired
} from '#adapter/database/repository/shared/time'
import type { DB } from '#adapter/database/types'
import { WreckageKnowledgeRepository } from '#app/port/repository/wreckage-knowledge'
import {
  WreckageKnowledge,
  WreckageSource
} from '#core/wreckage/type'
import { Coordinates } from '#core/world/value/coordinates'
import { Kysely } from 'kysely'

export class PostgresWreckageKnowledgeRepository implements WreckageKnowledgeRepository {
  private get db(): Kysely<DB> {
    return getDatabase()
  }

  async upsertMany(rows: WreckageKnowledge[]): Promise<void> {
    if (rows.length === 0) {
      return
    }
    await this.db
      .insertInto('wreckage_knowledge')
      .values(rows.map(row => ({
        player_id: row.player_id,
        cell_id: row.cell_id,
        plastic: row.plastic,
        mushroom: row.mushroom,
        plasma: row.plasma,
        seen_at: toTimestampRequired(row.seen_at),
        source: row.source,
      })))
      .onConflict(oc => oc.columns([
        'player_id',
        'cell_id'
      ]).doUpdateSet(eb => ({
        plastic: eb.ref('excluded.plastic'),
        mushroom: eb.ref('excluded.mushroom'),
        plasma: eb.ref('excluded.plasma'),
        seen_at: eb.ref('excluded.seen_at'),
        source: eb.ref('excluded.source'),
      })))
      .execute()
  }

  async deleteMany(keys: { player_id: string, cell_id: string }[]): Promise<void> {
    if (keys.length === 0) {
      return
    }
    await this.db
      .deleteFrom('wreckage_knowledge')
      .where(eb => eb.or(keys.map(key => eb.and([
        eb('player_id', '=', key.player_id),
        eb('cell_id', '=', key.cell_id),
      ]))))
      .execute()
  }

  async deleteByCell({ cell_id }: { cell_id: string }): Promise<void> {
    await this.db
      .deleteFrom('wreckage_knowledge')
      .where('cell_id', '=', cell_id)
      .execute()
  }

  async listByPlayer({ player_id }: { player_id: string }): Promise<(WreckageKnowledge & { coordinates: Coordinates })[]> {
    const rows = await this.db
      .selectFrom('wreckage_knowledge')
      .innerJoin('cell', 'cell.id', 'wreckage_knowledge.cell_id')
      .select([
        'wreckage_knowledge.player_id',
        'wreckage_knowledge.cell_id',
        'wreckage_knowledge.plastic',
        'wreckage_knowledge.mushroom',
        'wreckage_knowledge.plasma',
        'wreckage_knowledge.seen_at',
        'wreckage_knowledge.source',
        'cell.x',
        'cell.y',
      ])
      .where('wreckage_knowledge.player_id', '=', player_id)
      .execute()
    return rows.map(row => ({
      player_id: row.player_id,
      cell_id: row.cell_id,
      plastic: row.plastic,
      mushroom: row.mushroom,
      plasma: row.plasma,
      seen_at: fromTimestampRequired(row.seen_at),
      source: row.source as WreckageSource,
      coordinates: {
        x: row.x,
        y: row.y,
      },
    }))
  }
}
