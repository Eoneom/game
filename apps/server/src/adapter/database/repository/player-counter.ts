import { getDatabase } from '#adapter/database/context'
import type { DB } from '#adapter/database/types'
import {
  ObjectiveBackfillSources,
  PlayerCounterRepository
} from '#app/port/repository/player-counter'
import { ReportType } from '#core/communication/value/report-type'
import {
  META_BACKFILL_VERSION_COUNTER,
  META_EVALUATION_COUNTER
} from '#core/objective/counter'
import {
  Kysely,
  sql
} from 'kysely'

const toNumber = (value: unknown): number => Number(value ?? 0)

export class PostgresPlayerCounterRepository implements PlayerCounterRepository {
  private get db(): Kysely<DB> {
    return getDatabase()
  }

  async add({
    player_id,
    code,
    delta,
  }: { player_id: string, code: string, delta: number }): Promise<void> {
    await this.db
      .insertInto('player_counter')
      .values({
        player_id,
        code,
        value: delta,
      })
      .onConflict(oc => oc.columns([
        'player_id',
        'code',
      ]).doUpdateSet({
        value: sql<string>`player_counter.value + excluded.value`,
        updated_at: sql<Date>`now()`,
      }))
      .execute()
  }

  async raiseTo({
    player_id,
    values,
  }: { player_id: string, values: Record<string, number> }): Promise<void> {
    const entries = Object.entries(values)
    if (entries.length === 0) {
      return
    }
    await this.db
      .insertInto('player_counter')
      .values(entries.map(([
        code,
        value 
      ]) => ({
        player_id,
        code,
        value: Math.max(0, Math.floor(value)),
      })))
      .onConflict(oc => oc.columns([
        'player_id',
        'code',
      ]).doUpdateSet({
        value: sql<string>`GREATEST(player_counter.value, excluded.value)`,
        updated_at: sql<Date>`now()`,
      }))
      .execute()
  }

  async listByPlayer({ player_id }: { player_id: string }): Promise<Record<string, number>> {
    const rows = await this.db
      .selectFrom('player_counter')
      .select([
        'code',
        'value',
      ])
      .where('player_id', '=', player_id)
      .execute()
    return Object.fromEntries(rows.map(row => [
      row.code,
      Number(row.value),
    ]))
  }

  async lockEvaluation({ player_id }: { player_id: string }): Promise<void> {
    await this.db
      .insertInto('player_counter')
      .values({
        player_id,
        code: META_EVALUATION_COUNTER,
        value: 0,
      })
      .onConflict(oc => oc.doNothing())
      .execute()
    await this.db
      .selectFrom('player_counter')
      .select('value')
      .where('player_id', '=', player_id)
      .where('code', '=', META_EVALUATION_COUNTER)
      .forUpdate()
      .execute()
  }

  async readBackfillSources({ player_id }: { player_id: string }): Promise<ObjectiveBackfillSources> {
    const row = await sql<Record<keyof ObjectiveBackfillSources, string | number | null>>`
      SELECT
        (SELECT coalesce(sum(b.level), 0) FROM building b JOIN city c ON c.id = b.city_id WHERE c.player_id = ${player_id}) AS building_levels,
        (SELECT count(*) FROM city WHERE player_id = ${player_id}) AS cities_owned,
        (SELECT coalesce(sum(level), 0) FROM technology WHERE player_id = ${player_id}) AS technology_levels,
        (SELECT coalesce(sum(count), 0) FROM troop WHERE player_id = ${player_id}) AS troops_owned,
        (SELECT coalesce(sum(count), 0) FROM defense WHERE player_id = ${player_id}) AS defenses_owned,
        (SELECT count(*) FROM outpost WHERE player_id = ${player_id}) AS outposts_owned,
        (SELECT count(*) FROM exchange_trade t JOIN exchange_order o ON o.id IN (t.buy_order_id, t.sell_order_id) WHERE o.player_id = ${player_id}) AS trades_filled,
        (SELECT coalesce(sum(t.lots * t.price), 0) FROM exchange_trade t JOIN exchange_order o ON o.id = t.sell_order_id WHERE o.player_id = ${player_id}) AS water_earned,
        (SELECT count(*) FROM report WHERE player_id = ${player_id} AND type = ${ReportType.TRANSPORT}) AS transport_reports,
        (SELECT count(*) FROM report r JOIN report_spy s ON s.report_id = r.id WHERE r.player_id = ${player_id} AND r.type = ${ReportType.SPY} AND (s.metadata_json->>'success')::boolean IS TRUE) AS spy_reports,
        (SELECT count(*) FROM report WHERE player_id = ${player_id} AND type = ${ReportType.EXPLORATION}) AS exploration_reports,
        (SELECT count(*) FROM report r JOIN report_reinforcement rr ON rr.report_id = r.id WHERE rr.owner_player_id = ${player_id} AND r.type = ${ReportType.REINFORCEMENT}) AS reinforcement_reports
    `.execute(this.db)
    const sources = row.rows[0]
    return {
      building_levels: toNumber(sources?.building_levels),
      cities_owned: toNumber(sources?.cities_owned),
      technology_levels: toNumber(sources?.technology_levels),
      troops_owned: toNumber(sources?.troops_owned),
      defenses_owned: toNumber(sources?.defenses_owned),
      outposts_owned: toNumber(sources?.outposts_owned),
      trades_filled: toNumber(sources?.trades_filled),
      water_earned: toNumber(sources?.water_earned),
      transport_reports: toNumber(sources?.transport_reports),
      spy_reports: toNumber(sources?.spy_reports),
      exploration_reports: toNumber(sources?.exploration_reports),
      reinforcement_reports: toNumber(sources?.reinforcement_reports),
    }
  }

  async listPlayersToBackfill({
    version,
    after_id,
    limit,
  }: { version: number, after_id: string | null, limit: number }): Promise<string[]> {
    let query = this.db
      .selectFrom('player')
      .leftJoin('player_counter', join => join
        .onRef('player_counter.player_id', '=', 'player.id')
        .on('player_counter.code', '=', META_BACKFILL_VERSION_COUNTER))
      .select('player.id')
      .where('player.system_controlled', '=', false)
      .where(eb => eb.or([
        eb('player_counter.value', 'is', null),
        eb('player_counter.value', '<', String(version)),
      ]))
      .orderBy('player.id')
      .limit(limit)
    if (after_id) {
      query = query.where('player.id', '>', after_id)
    }
    const rows = await query.execute()
    return rows.map(row => row.id)
  }

  async listHumanPlayerIds({
    after_id,
    limit,
  }: { after_id: string | null, limit: number }): Promise<string[]> {
    let query = this.db
      .selectFrom('player')
      .select('id')
      .where('system_controlled', '=', false)
      .orderBy('id')
      .limit(limit)
    if (after_id) {
      query = query.where('id', '>', after_id)
    }
    const rows = await query.execute()
    return rows.map(row => row.id)
  }
}
