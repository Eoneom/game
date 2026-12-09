import { getDatabase } from '#adapter/database/context'
import { Terrain } from '#core/world/value/terrain'
import type { DB } from '#adapter/database/types'
import {
  fromTimestamp,
  fromTimestampRequired,
  toTimestamp,
  toTimestampRequired,
} from '#adapter/database/repository/shared/time'
import type {
  HumanSettlement,
  NewWorldEvent,
  ParticipantDelta,
  WorldEventRepository,
} from '#app/port/repository/world-event'
import type { ExchangeResource } from '#core/exchange/value/resource'
import type { FactionCode } from '#core/faction/constant/code'
import type { StoredCounterCode } from '#core/objective/counter'
import type { Coordinates } from '#core/world/value/coordinates'
import type {
  WorldEventCode,
  WorldEventKind,
  WorldEventSource,
  WorldEventStatus,
} from '#core/world-event/constant/code'
import type {
  ClearingCost,
  WorldEventClearingRecord,
  WorldEventParams,
  WorldEventParticipantRecord,
  WorldEventRecord,
  WorldEventSettingsRecord,
  WorldEventState,
} from '#core/world-event/type'
import { isId } from '#shared/identification'
import {
  Insertable,
  Kysely,
  Selectable,
  sql,
} from 'kysely'

const toRecord = (row: Selectable<DB['world_event']>): WorldEventRecord => ({
  id: row.id,
  kind: row.kind as WorldEventKind,
  code: row.code as WorldEventCode,
  status: row.status as WorldEventStatus,
  source: row.source as WorldEventSource,
  announce_at: fromTimestampRequired(row.announce_at),
  starts_at: fromTimestampRequired(row.starts_at),
  ends_at: fromTimestampRequired(row.ends_at),
  finished_at: fromTimestamp(row.finished_at),
  region: row.region_x !== null && row.region_y !== null && row.region_radius !== null
    ? {
      center: {
        x: row.region_x,
        y: row.region_y,
      },
      radius: row.region_radius,
    }
    : null,
  point: row.point_x !== null && row.point_y !== null
    ? {
      x: row.point_x,
      y: row.point_y,
    }
    : null,
  params: (row.params_json ?? {}) as WorldEventParams,
  state: (row.state_json ?? {}) as WorldEventState,
  created_by_player_id: row.created_by_player_id,
  created_at: fromTimestampRequired(row.created_at),
})

const toRow = (record: NewWorldEvent): Insertable<DB['world_event']> => ({
  ...(record.id ? { id: record.id } : {}),
  kind: record.kind,
  code: record.code,
  status: record.status,
  source: record.source,
  announce_at: toTimestampRequired(record.announce_at),
  starts_at: toTimestampRequired(record.starts_at),
  ends_at: toTimestampRequired(record.ends_at),
  finished_at: toTimestamp(record.finished_at),
  region_x: record.region?.center.x ?? null,
  region_y: record.region?.center.y ?? null,
  region_radius: record.region?.radius ?? null,
  point_x: record.point?.x ?? null,
  point_y: record.point?.y ?? null,
  params_json: JSON.stringify(record.params),
  state_json: JSON.stringify(record.state),
  created_by_player_id: record.created_by_player_id,
})

const toParticipant = (row: Selectable<DB['world_event_participant']>): WorldEventParticipantRecord => ({
  world_event_id: row.world_event_id,
  player_id: row.player_id,
  score: Number(row.score),
  horde_value_destroyed: Number(row.horde_value_destroyed),
  waves_held: row.waves_held,
  waves_lost: row.waves_lost,
  lots_sold: row.lots_sold,
  rewarded_at: fromTimestamp(row.rewarded_at),
})

const toClearing = (row: Selectable<DB['world_event_clearing']>): WorldEventClearingRecord => ({
  id: row.id,
  world_event_id: row.world_event_id,
  player_id: row.player_id,
  launch_city_id: row.launch_city_id,
  target_kind: row.target_kind as WorldEventClearingRecord['target_kind'],
  target_id: row.target_id,
  center: {
    x: row.center_x,
    y: row.center_y,
  },
  radius: row.radius,
  starts_at: fromTimestampRequired(row.starts_at),
  ends_at: fromTimestampRequired(row.ends_at),
  cost: {
    plastic: 0,
    mushroom: 0,
    plasma: 0,
    ...(row.cost_json as Partial<ClearingCost> | null ?? {}),
  },
  end_notified_at: fromTimestamp(row.end_notified_at),
  refunded_at: fromTimestamp(row.refunded_at),
  created_at: fromTimestampRequired(row.created_at),
})

export class PostgresWorldEventRepository implements WorldEventRepository {
  private get db(): Kysely<DB> {
    return getDatabase()
  }

  async create(record: NewWorldEvent): Promise<string> {
    const row = await this.db.insertInto('world_event').values(toRow(record)).returning('id').executeTakeFirstOrThrow()
    return row.id
  }

  async createStory(record: NewWorldEvent): Promise<string | null> {
    const row = await this.db
      .insertInto('world_event')
      .values(toRow(record))
      .onConflict(oc => oc.column('code').where(sql<boolean>`kind = 'story'`).doNothing())
      .returning('id')
      .executeTakeFirst()
    return row?.id ?? null
  }

  async getById(id: string): Promise<WorldEventRecord | null> {
    if (!isId(id)) {
      return null
    }
    const row = await this.db.selectFrom('world_event').selectAll().where('id', '=', id).executeTakeFirst()
    return row ? toRecord(row) : null
  }

  async getForUpdate(id: string): Promise<WorldEventRecord | null> {
    if (!isId(id)) {
      return null
    }
    const row = await this.db.selectFrom('world_event').selectAll().where('id', '=', id).forUpdate().executeTakeFirst()
    return row ? toRecord(row) : null
  }

  async transition({
    id,
    from,
    to,
    finished_at,
  }: { id: string, from: WorldEventStatus[], to: WorldEventStatus, finished_at?: number | null }): Promise<boolean> {
    const result = await this.db
      .updateTable('world_event')
      .set({
        status: to,
        ...(finished_at !== undefined ? { finished_at: toTimestamp(finished_at) } : {}),
      })
      .where('id', '=', id)
      .where('status', 'in', from)
      .executeTakeFirst()
    return Number(result.numUpdatedRows) > 0
  }

  async update(record: WorldEventRecord): Promise<void> {
    const row = toRow(record)
    delete row.id
    await this.db.updateTable('world_event').set(row).where('id', '=', record.id).execute()
  }

  async listByStatuses(statuses: WorldEventStatus[]): Promise<WorldEventRecord[]> {
    if (statuses.length === 0) {
      return []
    }
    const rows = await this.db
      .selectFrom('world_event')
      .selectAll()
      .where('status', 'in', statuses)
      .orderBy('starts_at')
      .execute()
    return rows.map(toRecord)
  }

  async listRecentFinished(limit: number): Promise<WorldEventRecord[]> {
    const rows = await this.db
      .selectFrom('world_event')
      .selectAll()
      .where('status', '=', 'finished')
      .orderBy('finished_at', 'desc')
      .limit(limit)
      .execute()
    return rows.map(toRecord)
  }

  async listDue(at: number): Promise<WorldEventRecord[]> {
    const when = toTimestampRequired(at)
    const rows = await this.db
      .selectFrom('world_event')
      .selectAll()
      .where(eb => eb.or([
        eb.and([
          eb('status', '=', 'scheduled'),
          eb('announce_at', '<=', when),
        ]),
        eb.and([
          eb('status', 'in', [
            'scheduled',
            'announced',
          ]),
          eb('starts_at', '<=', when),
        ]),
        eb.and([
          eb('status', '=', 'active'),
          eb('ends_at', '<=', when),
        ]),
      ]))
      .orderBy('starts_at')
      .execute()
    return rows.map(toRecord)
  }

  async lastStartsAt(): Promise<Partial<Record<string, number>>> {
    const rows = await this.db
      .selectFrom('world_event')
      .select([
        'code',
        eb => eb.fn.max('starts_at').as('starts_at'),
      ])
      .where('status', '<>', 'cancelled')
      .groupBy('code')
      .execute()
    return Object.fromEntries(rows.map(row => [
      row.code,
      fromTimestampRequired(row.starts_at as Date),
    ]))
  }

  async listStoryCodes(): Promise<string[]> {
    const rows = await this.db.selectFrom('world_event').select('code').where('kind', '=', 'story').execute()
    return rows.map(row => row.code)
  }

  async lastFinishedAt(): Promise<Partial<Record<string, number>>> {
    const rows = await this.db
      .selectFrom('world_event')
      .select([
        'code',
        eb => eb.fn.max('finished_at').as('finished_at'),
      ])
      .where('status', '=', 'finished')
      .groupBy('code')
      .execute()
    return Object.fromEntries(rows
      .filter(row => row.finished_at !== null)
      .map(row => [
        row.code,
        fromTimestampRequired(row.finished_at as Date),
      ]))
  }

  async listFinishedSince({
    codes,
    since,
  }: { codes: string[], since: number }): Promise<WorldEventRecord[]> {
    if (codes.length === 0) {
      return []
    }
    const rows = await this.db
      .selectFrom('world_event')
      .selectAll()
      .where('status', '=', 'finished')
      .where('code', 'in', codes)
      .where('ends_at', '>=', toTimestampRequired(since))
      .orderBy('ends_at')
      .execute()
    return rows.map(toRecord)
  }

  async listRecentRegions({ since }: { since: number }): Promise<Coordinates[]> {
    const rows = await this.db
      .selectFrom('world_event')
      .select([
        'region_x',
        'region_y',
      ])
      .where('kind', '=', 'environment')
      .where('status', '<>', 'cancelled')
      .where('starts_at', '>=', toTimestampRequired(since))
      .where('region_x', 'is not', null)
      .execute()
    return rows.map(row => ({
      x: row.region_x as number,
      y: row.region_y as number,
    }))
  }

  async getSettings(): Promise<WorldEventSettingsRecord> {
    const row = await this.db.selectFrom('world_event_settings').selectAll().where('id', '=', 1).executeTakeFirst()
    if (!row) {
      const anchor_at = new Date()
      await this.db
        .insertInto('world_event_settings')
        .values({
          id: 1,
          anchor_at,
          scheduler_enabled: true,
        })
        .onConflict(oc => oc.column('id').doNothing())
        .execute()
      return {
        anchor_at: anchor_at.getTime(),
        scheduler_enabled: true,
        code_anchors: {},
      }
    }
    return {
      anchor_at: fromTimestampRequired(row.anchor_at),
      scheduler_enabled: row.scheduler_enabled,
      code_anchors: (row.code_anchors_json ?? {}) as Partial<Record<string, number>>,
    }
  }

  async createClearing(record: Omit<WorldEventClearingRecord, 'created_at' | 'end_notified_at' | 'refunded_at'>): Promise<void> {
    await this.db
      .insertInto('world_event_clearing')
      .values({
        id: record.id,
        world_event_id: record.world_event_id,
        player_id: record.player_id,
        launch_city_id: record.launch_city_id,
        target_kind: record.target_kind,
        target_id: record.target_id,
        center_x: record.center.x,
        center_y: record.center.y,
        radius: record.radius,
        starts_at: toTimestampRequired(record.starts_at),
        ends_at: toTimestampRequired(record.ends_at),
        cost_json: JSON.stringify(record.cost),
      })
      .execute()
  }

  async listClearings(world_event_ids: string[]): Promise<WorldEventClearingRecord[]> {
    const ids = world_event_ids.filter(isId)
    if (ids.length === 0) {
      return []
    }
    const rows = await this.db
      .selectFrom('world_event_clearing')
      .selectAll()
      .where('world_event_id', 'in', ids)
      .orderBy('created_at')
      .orderBy('id')
      .execute()
    return rows.map(toClearing)
  }

  async listClearingsToClose(at: number): Promise<WorldEventClearingRecord[]> {
    const rows = await this.db
      .selectFrom('world_event_clearing')
      .selectAll()
      .where('end_notified_at', 'is', null)
      .where('refunded_at', 'is', null)
      .where('ends_at', '<=', toTimestampRequired(at))
      .orderBy('ends_at')
      .execute()
    return rows.map(toClearing)
  }

  async markClearingsNotified({
    ids,
    at,
  }: { ids: string[], at: number }): Promise<void> {
    if (ids.length === 0) {
      return
    }
    await this.db.updateTable('world_event_clearing').set({ end_notified_at: toTimestampRequired(at) }).where('id', 'in', ids).execute()
  }

  async markClearingsRefunded({
    ids,
    at,
  }: { ids: string[], at: number }): Promise<void> {
    if (ids.length === 0) {
      return
    }
    await this.db
      .updateTable('world_event_clearing')
      .set({
        refunded_at: toTimestampRequired(at),
        end_notified_at: toTimestampRequired(at),
      })
      .where('id', 'in', ids)
      .execute()
  }

  async setSchedulerEnabled(enabled: boolean): Promise<void> {
    await this.getSettings()
    await this.db.updateTable('world_event_settings').set({ scheduler_enabled: enabled }).where('id', '=', 1).execute()
  }

  async addToParticipant({
    world_event_id,
    player_id,
    delta,
  }: { world_event_id: string, player_id: string, delta: ParticipantDelta }): Promise<{ created: boolean }> {
    const values = {
      score: delta.score ?? 0,
      horde_value_destroyed: delta.horde_value_destroyed ?? 0,
      waves_held: delta.waves_held ?? 0,
      waves_lost: delta.waves_lost ?? 0,
      lots_sold: delta.lots_sold ?? 0,
    }
    const row = await this.db
      .insertInto('world_event_participant')
      .values({
        world_event_id,
        player_id,
        ...values,
      })
      .onConflict(oc => oc.columns([
        'world_event_id',
        'player_id',
      ]).doUpdateSet({
        score: sql`world_event_participant.score + excluded.score`,
        horde_value_destroyed: sql`world_event_participant.horde_value_destroyed + excluded.horde_value_destroyed`,
        waves_held: sql`world_event_participant.waves_held + excluded.waves_held`,
        waves_lost: sql`world_event_participant.waves_lost + excluded.waves_lost`,
        lots_sold: sql`world_event_participant.lots_sold + excluded.lots_sold`,
      }))
      // `xmax = 0` only for a freshly inserted row.
      .returning(sql<boolean>`(xmax = 0)`.as('created'))
      .executeTakeFirstOrThrow()
    return { created: Boolean(row.created) }
  }

  async getParticipant({
    world_event_id,
    player_id,
  }: { world_event_id: string, player_id: string }): Promise<WorldEventParticipantRecord | null> {
    const row = await this.db
      .selectFrom('world_event_participant')
      .selectAll()
      .where('world_event_id', '=', world_event_id)
      .where('player_id', '=', player_id)
      .executeTakeFirst()
    return row ? toParticipant(row) : null
  }

  async listParticipants(world_event_id: string): Promise<WorldEventParticipantRecord[]> {
    const rows = await this.db
      .selectFrom('world_event_participant')
      .selectAll()
      .where('world_event_id', '=', world_event_id)
      .orderBy('score', 'desc')
      .orderBy('player_id')
      .execute()
    return rows.map(toParticipant)
  }

  async countParticipants(world_event_ids: string[]): Promise<Record<string, number>> {
    if (world_event_ids.length === 0) {
      return {}
    }
    const rows = await this.db
      .selectFrom('world_event_participant')
      .select([
        'world_event_id',
        eb => eb.fn.countAll<string>().as('count'),
      ])
      .where('world_event_id', 'in', world_event_ids)
      .groupBy('world_event_id')
      .execute()
    return Object.fromEntries(rows.map(row => [
      row.world_event_id,
      Number(row.count),
    ]))
  }

  async markRewarded({
    world_event_id,
    player_ids,
    at,
  }: { world_event_id: string, player_ids: string[], at: number }): Promise<void> {
    if (player_ids.length === 0) {
      return
    }
    await this.db
      .updateTable('world_event_participant')
      .set({ rewarded_at: toTimestampRequired(at) })
      .where('world_event_id', '=', world_event_id)
      .where('player_id', 'in', player_ids)
      .execute()
  }

  async listHumanSettlements(): Promise<HumanSettlement[]> {
    const [
      cities,
      outposts,
    ] = await Promise.all([
      this.db
        .selectFrom('city')
        .innerJoin('player', 'player.id', 'city.player_id')
        .innerJoin('cell', 'cell.id', 'city.cell_id')
        .select([
          'city.id',
          'city.player_id',
          'city.name',
          'city.cell_id',
          'cell.x',
          'cell.y',
        ])
        .where('player.system_controlled', '=', false)
        .orderBy('city.id')
        .execute(),
      this.db
        .selectFrom('outpost')
        .innerJoin('player', 'player.id', 'outpost.player_id')
        .innerJoin('cell', 'cell.id', 'outpost.cell_id')
        .select([
          'outpost.id',
          'outpost.player_id',
          'outpost.cell_id',
          'cell.x',
          'cell.y',
        ])
        .where('player.system_controlled', '=', false)
        .orderBy('outpost.id')
        .execute(),
    ])
    return [
      ...cities.map(row => ({
        kind: 'city' as const,
        id: row.id,
        player_id: row.player_id,
        name: row.name,
        cell_id: row.cell_id,
        coordinates: {
          x: row.x,
          y: row.y,
        },
      })),
      ...outposts.map(row => ({
        kind: 'outpost' as const,
        id: row.id,
        player_id: row.player_id,
        name: null,
        cell_id: row.cell_id,
        coordinates: {
          x: row.x,
          y: row.y,
        },
      })),
    ]
  }

  async listActiveHumanIds(since: number): Promise<string[]> {
    const rows = await this.db
      .selectFrom('auth')
      .innerJoin('player', 'player.id', 'auth.player_id')
      .select('auth.player_id')
      .distinct()
      .where('player.system_controlled', '=', false)
      .where('auth.last_action_at', '>=', toTimestampRequired(since))
      .orderBy('auth.player_id')
      .execute()
    return rows.map(row => row.player_id)
  }

  async listHumanPlayerIds(): Promise<string[]> {
    const rows = await this.db.selectFrom('player').select('id').where('system_controlled', '=', false).orderBy('id').execute()
    return rows.map(row => row.id)
  }

  async sumCounter(counter: StoredCounterCode): Promise<number> {
    const row = await this.db
      .selectFrom('player_counter')
      .innerJoin('player', 'player.id', 'player_counter.player_id')
      .select(eb => eb.fn.sum<string>('player_counter.value').as('total'))
      .where('player.system_controlled', '=', false)
      .where('player_counter.code', '=', counter)
      .executeTakeFirst()
    return Number(row?.total ?? 0)
  }

  async listTradePrices({
    faction_code,
    resource,
    since,
  }: { faction_code: FactionCode, resource: ExchangeResource, since: number }): Promise<number[]> {
    const rows = await this.db
      .selectFrom('exchange_trade')
      .select('price')
      .where('faction_code', '=', faction_code)
      .where('resource', '=', resource)
      .where('executed_at', '>=', toTimestampRequired(since))
      .execute()
    return rows.map(row => row.price)
  }

  async listCellsForPlacement(): Promise<{ id: string, coordinates: Coordinates, terrain: Terrain, settled: boolean }[]> {
    const rows = await this.db
      .selectFrom('cell')
      .leftJoin('city', 'city.cell_id', 'cell.id')
      .leftJoin('outpost', 'outpost.cell_id', 'cell.id')
      .select([
        'cell.id',
        'cell.x',
        'cell.y',
        'cell.terrain',
        eb => eb.or([
          eb('city.id', 'is not', null),
          eb('outpost.id', 'is not', null),
        ]).as('settled'),
      ])
      .execute()
    return rows.map(row => ({
      id: row.id,
      coordinates: {
        x: row.x,
        y: row.y,
      },
      terrain: row.terrain as Terrain,
      settled: Boolean(row.settled),
    }))
  }

  async listMovementIds(world_event_id: string): Promise<string[]> {
    const rows = await this.db
      .selectFrom('movement')
      .select('id')
      .where('world_event_id', '=', world_event_id)
      // A horde already fighting finishes its battle.
      .where(eb => eb.not(eb.exists(eb.selectFrom('battle').select('battle.id').whereRef('battle.movement_id', '=', 'movement.id'))))
      .execute()
    return rows.map(row => row.id)
  }

  async countMovements(world_event_ids: string[]): Promise<Record<string, number>> {
    if (world_event_ids.length === 0) {
      return {}
    }
    const rows = await this.db
      .selectFrom('movement')
      .select([
        'world_event_id',
        eb => eb.fn.countAll<string>().as('count'),
      ])
      .where('world_event_id', 'in', world_event_ids)
      .groupBy('world_event_id')
      .execute()
    return Object.fromEntries(rows.map(row => [
      row.world_event_id as string,
      Number(row.count),
    ]))
  }

  async listHordeBattleReports({
    world_event_id,
    player_id,
  }: { world_event_id: string, player_id: string }): Promise<{ report_id: string, city_id: string | null, wave: number, held: boolean }[]> {
    const rows = await this.db
      .selectFrom('report_battle')
      .innerJoin('report', 'report.id', 'report_battle.report_id')
      .select([
        'report_battle.report_id',
        'report_battle.target_id',
        'report_battle.winner',
        'report_battle.perspective',
        sql<string>`report_battle.outcome_json -> 'world_event' ->> 'wave'`.as('wave'),
      ])
      .where('report.player_id', '=', player_id)
      .where('report_battle.perspective', '=', 'defender')
      .where(sql<string>`report_battle.outcome_json -> 'world_event' ->> 'id'`, '=', world_event_id)
      .execute()
    return rows.map(row => ({
      report_id: row.report_id,
      city_id: row.target_id,
      wave: Number(row.wave),
      held: row.winner !== 'attacker',
    }))
  }
}
