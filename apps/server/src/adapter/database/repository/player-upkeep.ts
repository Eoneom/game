import { getDatabase } from '#adapter/database/context'
import type { DB } from '#adapter/database/types'
import {
  fromTimestamp,
  fromTimestampRequired,
  toTimestamp,
  toTimestampRequired,
} from '#adapter/database/repository/shared/time'
import type {
  PlayerUpkeepRepository,
  UpkeepStackRow,
} from '#app/port/repository/player-upkeep'
import type { TroopCode } from '#core/troop/constant/code'
import { TroopEntity } from '#core/troop/entity'
import {
  EMPTY_DESERTION_PENDING,
  type PlayerUpkeepState,
  type UpkeepDesertionPending,
} from '#core/troop/upkeep'
import type { ReportUpkeepMetadata } from '#core/troop/view'
import type {
  Kysely,
  Selectable,
} from 'kysely'

const toState = (row: Selectable<DB['player_upkeep']>): PlayerUpkeepState => ({
  player_id: row.player_id,
  charge_from: fromTimestampRequired(row.charge_from),
  charged_at: fromTimestampRequired(row.charged_at),
  carry: Number(row.carry),
  rate_per_hour: Number(row.rate_per_hour),
  raw_rate_per_hour: Number(row.raw_rate_per_hour),
  en_ville_per_hour: Number(row.en_ville_per_hour),
  en_campagne_per_hour: Number(row.en_campagne_per_hour),
  mushroom_production_per_hour: Number(row.mushroom_production_per_hour),
  hour_started_at: fromTimestampRequired(row.hour_started_at),
  hour_owed: Number(row.hour_owed),
  hour_paid: Number(row.hour_paid),
  shortage_since: fromTimestamp(row.shortage_since),
  low_reserves_warned: row.low_reserves_warned,
  desertion_carry: Number(row.desertion_carry),
  // `{}` for the rows the migration wrote.
  desertion_pending: {
    ...EMPTY_DESERTION_PENDING,
    ...(row.desertion_pending_json as Partial<UpkeepDesertionPending> | null ?? {}),
  },
  desertion_reported_at: fromTimestamp(row.desertion_reported_at),
})

export class PostgresPlayerUpkeepRepository implements PlayerUpkeepRepository {
  private get db(): Kysely<DB> {
    return getDatabase()
  }

  async get(player_id: string): Promise<PlayerUpkeepState | null> {
    const row = await this.db.selectFrom('player_upkeep').selectAll().where('player_id', '=', player_id).executeTakeFirst()
    return row ? toState(row) : null
  }

  async listAll(): Promise<PlayerUpkeepState[]> {
    const rows = await this.db.selectFrom('player_upkeep').selectAll().execute()
    return rows.map(toState)
  }

  async save(state: PlayerUpkeepState): Promise<void> {
    const values = {
      player_id: state.player_id,
      charge_from: toTimestampRequired(state.charge_from),
      charged_at: toTimestampRequired(state.charged_at),
      carry: state.carry,
      rate_per_hour: state.rate_per_hour,
      raw_rate_per_hour: state.raw_rate_per_hour,
      en_ville_per_hour: state.en_ville_per_hour,
      en_campagne_per_hour: state.en_campagne_per_hour,
      mushroom_production_per_hour: state.mushroom_production_per_hour,
      hour_started_at: toTimestampRequired(state.hour_started_at),
      hour_owed: state.hour_owed,
      hour_paid: state.hour_paid,
      shortage_since: toTimestamp(state.shortage_since),
      low_reserves_warned: state.low_reserves_warned,
      desertion_carry: state.desertion_carry,
      desertion_pending_json: JSON.stringify(state.desertion_pending),
      desertion_reported_at: toTimestamp(state.desertion_reported_at),
    }
    await this.db
      .insertInto('player_upkeep')
      .values(values)
      .onConflict(oc => oc.column('player_id').doUpdateSet(values))
      .execute()
  }

  async listStacks({ player_id }: { player_id?: string } = {}): Promise<UpkeepStackRow[]> {
    let query = this.db
      .selectFrom('troop')
      .leftJoin('movement', 'movement.id', 'troop.movement_id')
      .select(({ fn }) => [
        'troop.player_id',
        'troop.code',
        'troop.cell_id',
        fn.sum<string>('troop.count').as('count'),
      ])
      .where('troop.count', '>', 0)
      .where(eb => eb.or([
        eb('troop.movement_id', 'is', null),
        eb('movement.world_event_id', 'is', null),
      ]))
    if (player_id) {
      query = query.where('troop.player_id', '=', player_id)
    }
    const rows = await query
      .groupBy([
        'troop.player_id',
        'troop.code',
        'troop.cell_id',
      ])
      .execute()
    return rows.map(row => ({
      player_id: row.player_id,
      code: row.code as TroopCode,
      cell_id: row.cell_id,
      count: Number(row.count),
    }))
  }

  async listStationed(player_id: string): Promise<TroopEntity[]> {
    const rows = await this.db
      .selectFrom('troop')
      .selectAll()
      .where('player_id', '=', player_id)
      .where('cell_id', 'is not', null)
      .where('count', '>', 0)
      .execute()
    return rows.map(row => TroopEntity.create({
      id: row.id,
      code: row.code as TroopCode,
      player_id: row.player_id,
      cell_id: row.cell_id,
      count: row.count,
      movement_id: row.movement_id,
    }))
  }

  async listBattleCellIds(): Promise<string[]> {
    const rows = await this.db
      .selectFrom('battle')
      .select('cell_id')
      .distinct()
      .where('status', '=', 'in_progress')
      .execute()
    return rows.map(row => row.cell_id)
  }

  async saveReport({
    report_id,
    metadata,
  }: { report_id: string, metadata: ReportUpkeepMetadata }): Promise<void> {
    await this.db
      .insertInto('report_upkeep')
      .values({
        report_id,
        metadata_json: JSON.stringify(metadata),
      })
      .execute()
  }

  async getReport(report_id: string): Promise<ReportUpkeepMetadata | null> {
    const row = await this.db.selectFrom('report_upkeep').select('metadata_json').where('report_id', '=', report_id).executeTakeFirst()
    return row ? row.metadata_json as unknown as ReportUpkeepMetadata : null
  }
}
