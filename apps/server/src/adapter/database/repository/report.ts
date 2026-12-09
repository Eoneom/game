import { ReportEntity } from '#core/communication/report/entity'
import { Resource } from '#shared/resource'
import {
  BattleReportEntry,
  ReportListEntry,
  ReportRepository,
  SpyIntelEntry,
  SpyReportEntry,
  TradeReportEntry,
} from '#app/port/repository/report'
import { ReportTradeMetadata } from '#core/exchange/type'
import type { ReportExpeditionMetadata } from '#core/expedition/report'
import type { ReportRelicMetadata } from '#core/relic/report'
import type { ReportGuildMetadata } from '#core/guild/report'
import type {
  ReportCaravanMetadata,
  ReportWorldEventMetadata,
} from '#core/world-event/type'
import {
  getReportSpyByReportId,
  insertReportSpyRow,
} from '#adapter/database/repository/report-spy'
import {
  ReportSpyDetectedMetadata,
  ReportSpyMetadata,
  SpyTarget,
} from '#core/intel/type'
import { PostgreSQLGenericRepository } from '#adapter/database/repository/generic'
import { withTransaction } from '#adapter/database/context'
import { CommunicationError } from '#core/communication/error'
import { ReportType } from '#core/communication/value/report-type'
import { TroopCode } from '#core/troop/constant/code'
import type { DB } from '#adapter/database/types'
import {
  Insertable,
  Kysely,
  Selectable,
  sql
} from 'kysely'
import { Coordinates } from '#core/world/value/coordinates'
import {
  fromTimestampRequired,
  toTimestampRequired
} from '#adapter/database/repository/shared/time'
import {
  getReportBattleByReportId,
  insertReportBattleRow,
} from '#adapter/database/repository/report-battle'
import { ReportBattleMetadata } from '#core/combat/type/report-battle-metadata'
import type { ReportInterceptionMetadata } from '#core/troop/interception/constant'
import { ReportPerspective } from '#core/combat/value/report-perspective'
import { BattleTargetKind } from '#core/combat/value/battle-target-kind'
import { BattleWinner } from '#core/combat/value/battle-winner'
import { CombatStrategy } from '#core/combat/value/combat-strategy'
import { FactionCode } from '#core/faction/constant/code'

export class PostgresReportRepository
  extends PostgreSQLGenericRepository<'report', ReportEntity>
  implements ReportRepository {

  constructor(db: Kysely<DB>) {
    super(db, 'report', CommunicationError.REPORT_NOT_FOUND)
  }

  async count({
    player_id,
    was_read
  }: {
    player_id: string
    was_read: boolean
  }): Promise<number> {
    const result = await this.db
      .selectFrom('report')
      .select(({ fn }) => fn.countAll<number>().as('count'))
      .where('player_id', '=', player_id)
      .where('was_read', '=', was_read)
      .executeTakeFirstOrThrow()

    return Number(result.count)
  }

  async markAllAsRead(player_id: string): Promise<void> {
    await this.db
      .updateTable('report')
      .set({ was_read: true })
      .where('player_id', '=', player_id)
      .where('was_read', '=', false)
      .execute()
  }

  async deleteReadOlderThan(before: number): Promise<number> {
    const result = await this.db
      .deleteFrom('report')
      .where('was_read', '=', true)
      .where('recorded_at', '<', toTimestampRequired(before))
      .executeTakeFirst()

    return Number(result.numDeletedRows)
  }

  async getById(id: string): Promise<ReportEntity> {
    return this.findByIdOrThrow(id)
  }

  async list({
    player_id,
    limit,
    offset,
    was_read
  }: {
    player_id: string
    limit: number
    offset: number
    was_read?: boolean
  }): Promise<{ reports: ReportListEntry[]; total: number }> {
    // Slice 075: the outcome word reads the battle side and winner, and the spy result, from the metadata rows.
    let select_query = this.db
      .selectFrom('report')
      .leftJoin('report_battle', 'report_battle.report_id', 'report.id')
      .leftJoin('report_spy', 'report_spy.report_id', 'report.id')
      .selectAll('report')
      .select([
        'report_battle.perspective as battle_perspective',
        'report_battle.winner as battle_winner',
        sql<boolean | null>`(report_spy.metadata_json->>'success')::boolean`.as('spy_success'),
        sql<boolean | null>`(report_spy.metadata_json->>'aborted')::boolean`.as('spy_aborted'),
      ])
      .where('report.player_id', '=', player_id)

    let count_query = this.db
      .selectFrom('report')
      .select(({ fn }) => fn.countAll<number>().as('count'))
      .where('player_id', '=', player_id)

    if (was_read !== undefined) {
      select_query = select_query.where('report.was_read', '=', was_read)
      count_query = count_query.where('was_read', '=', was_read)
    }

    const [
      rows,
      total_result
    ] = await Promise.all([
      // Unread first, newest first in each group (slice 075); `id` breaks ties so pages never overlap.
      select_query
        .orderBy('report.was_read', 'asc')
        .orderBy('report.recorded_at', 'desc')
        .orderBy('report.id', 'desc')
        .offset(offset)
        .limit(limit)
        .execute(),
      count_query.executeTakeFirstOrThrow()
    ])

    const reports = await Promise.all(rows.map(async ({
      battle_perspective,
      battle_winner,
      spy_success,
      spy_aborted,
      ...row
    }) => ({
      report: await this.loadEntity(row),
      battle: battle_perspective && battle_winner
        ? {
          perspective: battle_perspective as ReportPerspective,
          winner: battle_winner as BattleWinner,
        }
        : null,
      spy: spy_success === null || spy_success === undefined
        ? null
        : {
          success: spy_success,
          aborted: spy_aborted ?? false,
        },
    })))

    return {
      reports,
      total: Number(total_result.count)
    }
  }

  override async findById(id: string): Promise<ReportEntity | null> {
    const row = await this.db
      .selectFrom('report')
      .selectAll()
      .where('id', '=', id)
      .executeTakeFirst()

    if (!row) {
      return null
    }

    return this.loadEntity(row)
  }

  override async create(entity: ReportEntity | Omit<ReportEntity, 'id'>): Promise<string> {
    const with_id = entity as ReportEntity

    return withTransaction(async () => {
      const row = this.toRow(with_id)
      let report_id: string

      if (with_id.id) {
        await this.db
          .insertInto('report')
          .values({
            ...row,
            id: with_id.id
          })
          .onConflict((oc) => oc
            .column('id')
            .doUpdateSet({
              type: row.type,
              player_id: row.player_id,
              origin_x: row.origin_x,
              origin_y: row.origin_y,
              destination_x: row.destination_x,
              destination_y: row.destination_y,
              recorded_at: row.recorded_at,
              was_read: row.was_read,
              plastic: row.plastic,
              mushroom: row.mushroom,
              plasma: row.plasma,
              remaining_plastic: row.remaining_plastic,
              remaining_mushroom: row.remaining_mushroom,
              remaining_plasma: row.remaining_plasma,
              water: row.water,
              remaining_water: row.remaining_water,
            }))
          .execute()
        report_id = with_id.id
      } else {
        const without_id = { ...row }
        delete without_id.id
        const inserted = await this.db
          .insertInto('report')
          .values(without_id)
          .returning('id')
          .executeTakeFirstOrThrow()
        report_id = inserted.id
      }

      await this.syncTroops(report_id, with_id.troops)
      return report_id
    })
  }

  override async updateOne(
    entity: ReportEntity,
    options?: { upsert: boolean }
  ): Promise<void> {
    const row = this.toRow(entity)

    await withTransaction(async () => {
      if (options?.upsert) {
        await this.db
          .insertInto('report')
          .values({
            ...row,
            id: entity.id
          })
          .onConflict((oc) => oc
            .column('id')
            .doUpdateSet({
              type: row.type,
              player_id: row.player_id,
              origin_x: row.origin_x,
              origin_y: row.origin_y,
              destination_x: row.destination_x,
              destination_y: row.destination_y,
              recorded_at: row.recorded_at,
              was_read: row.was_read,
              plastic: row.plastic,
              mushroom: row.mushroom,
              plasma: row.plasma,
              remaining_plastic: row.remaining_plastic,
              remaining_mushroom: row.remaining_mushroom,
              remaining_plasma: row.remaining_plasma,
              water: row.water,
              remaining_water: row.remaining_water,
            }))
          .execute()
      } else {
        await this.db
          .updateTable('report')
          .set({
            type: row.type,
            player_id: row.player_id,
            origin_x: row.origin_x,
            origin_y: row.origin_y,
            destination_x: row.destination_x,
            destination_y: row.destination_y,
            recorded_at: row.recorded_at,
            was_read: row.was_read,
            plastic: row.plastic,
            mushroom: row.mushroom,
            plasma: row.plasma,
            remaining_plastic: row.remaining_plastic,
            remaining_mushroom: row.remaining_mushroom,
            remaining_plasma: row.remaining_plasma,
            water: row.water,
            remaining_water: row.remaining_water,
          })
          .where('id', '=', entity.id)
          .execute()
      }

      await this.syncTroops(entity.id, entity.troops)
    })
  }

  async createBattleReports({
    attacker_report,
    defender_report,
    attacker_metadata,
    defender_metadata,
    reinforcement_reports = [],
  }: {
    attacker_report: ReportEntity | null
    defender_report: ReportEntity
    attacker_metadata: ReportBattleMetadata
    defender_metadata: ReportBattleMetadata
    reinforcement_reports?: BattleReportEntry[]
  }): Promise<void> {
    await withTransaction(async () => {
      if (attacker_report) {
        await this.create(attacker_report)
        await this.insertBattleMetadata(attacker_report.id, attacker_metadata)
      }
      await this.create(defender_report)
      await this.insertBattleMetadata(defender_report.id, defender_metadata)
      for (const entry of reinforcement_reports) {
        await this.create(entry.report)
        await this.insertBattleMetadata(entry.report.id, entry.metadata)
      }
    })
  }

  async createReinforcementReport({
    report,
    owner_player_id,
  }: {
    report: ReportEntity
    owner_player_id: string
  }): Promise<void> {
    await withTransaction(async () => {
      await this.create(report)
      await this.db
        .insertInto('report_reinforcement')
        .values({
          report_id: report.id,
          owner_player_id,
        })
        .execute()
    })
  }

  async getReinforcementOwnerByReportId(report_id: string): Promise<string | null> {
    const row = await this.db
      .selectFrom('report_reinforcement')
      .select('owner_player_id')
      .where('report_id', '=', report_id)
      .executeTakeFirst()
    return row?.owner_player_id ?? null
  }

  private async insertBattleMetadata(report_id: string, metadata: ReportBattleMetadata): Promise<void> {
    await insertReportBattleRow(this.db, {
      report_id,
      battle_id: metadata.battle_id,
      movement_id: metadata.movement_id,
      perspective: metadata.perspective,
      attacker_player_id: metadata.attacker_player_id,
      defender_player_id: metadata.defender_player_id,
      attacker_faction_code: metadata.attacker_faction_code,
      defender_faction_code: metadata.defender_faction_code,
      target_kind: metadata.target_kind,
      target_id: metadata.target_id ?? null,
      winner: metadata.winner,
      attacker_strategy: metadata.attacker_strategy,
      defender_strategy: metadata.defender_strategy,
      rounds_played: metadata.rounds_played,
      // Slice 068: the context and the encounter block ride in the outcome JSON (no column change).
      outcome_json: metadata.context && metadata.context !== 'attack'
        ? {
          ...metadata.outcome,
          context: metadata.context,
          ...(metadata.encounter ? { encounter: metadata.encounter } : {}),
        }
        : metadata.outcome,
      casualties_attacker_json: metadata.casualties_attacker,
      casualties_defender_json: metadata.casualties_defender,
      round_summaries_json: metadata.round_summaries,
      sheltered_json: metadata.sheltered,
    })
  }

  async listAttackerLootByBattleIds(battle_ids: string[]): Promise<{ battle_id: string, loot: Resource }[]> {
    if (battle_ids.length === 0) {
      return []
    }
    const rows = await this.db
      .selectFrom('report_battle')
      .innerJoin('report', 'report.id', 'report_battle.report_id')
      .select([
        'report_battle.battle_id',
        'report.plastic',
        'report.mushroom',
        'report.plasma',
        'report.water',
      ])
      .where('report_battle.battle_id', 'in', battle_ids)
      .where('report_battle.perspective', '=', ReportPerspective.ATTACKER)
      .execute()
    return rows.map(row => ({
      battle_id: row.battle_id,
      loot: {
        plastic: row.plastic,
        mushroom: row.mushroom,
        plasma: row.plasma,
        water: row.water,
      },
    }))
  }

  async getBattleMetadataByReportId(report_id: string): Promise<ReportBattleMetadata | null> {
    const row = await getReportBattleByReportId(this.db, report_id)
    if (!row) {
      return null
    }
    const {
      context,
      encounter,
      ...outcome
    } = (row.outcome_json ?? {}) as ReportBattleMetadata['outcome'] & Pick<ReportBattleMetadata, 'context' | 'encounter'>
    return {
      ...(context ? { context } : {}),
      ...(encounter ? { encounter } : {}),
      battle_id: row.battle_id,
      movement_id: row.movement_id,
      perspective: row.perspective as ReportPerspective,
      attacker_player_id: row.attacker_player_id,
      defender_player_id: row.defender_player_id,
      attacker_faction_code: row.attacker_faction_code as FactionCode,
      defender_faction_code: row.defender_faction_code as FactionCode,
      target_kind: row.target_kind as BattleTargetKind,
      target_id: row.target_id,
      winner: row.winner as BattleWinner,
      attacker_strategy: row.attacker_strategy as CombatStrategy,
      defender_strategy: row.defender_strategy as CombatStrategy,
      rounds_played: row.rounds_played,
      outcome: outcome as ReportBattleMetadata['outcome'],
      casualties_attacker: row.casualties_attacker_json as ReportBattleMetadata['casualties_attacker'],
      casualties_defender: row.casualties_defender_json as ReportBattleMetadata['casualties_defender'],
      round_summaries: row.round_summaries_json as ReportBattleMetadata['round_summaries'],
      sheltered: {
        plastic: 0,
        mushroom: 0,
        plasma: 0,
        // Reports written before slice 035 have no water entry.
        water: 0,
        ...(row.sheltered_json as Partial<ReportBattleMetadata['sheltered']> | null),
      },
    }
  }

  async createSpyReports(entries: SpyReportEntry[]): Promise<void> {
    await withTransaction(async () => {
      for (const entry of entries) {
        await this.create(entry.report)
        const {
          target, ...metadata 
        } = entry.metadata
        await insertReportSpyRow(this.db, {
          report_id: entry.report.id,
          movement_id: entry.movement_id,
          spy_player_id: entry.spy_player_id,
          target_player_id: entry.target_player_id,
          target_json: target,
          metadata_json: metadata,
        })
      }
    })
  }

  async listLatestSpyIntel({
    player_id,
    coordinates
  }: {
    player_id: string
    coordinates: Coordinates[]
  }): Promise<SpyIntelEntry[]> {
    if (coordinates.length === 0) {
      return []
    }
    const rows = await this.db
      .selectFrom('report')
      .innerJoin('report_spy', 'report_spy.report_id', 'report.id')
      .distinctOn([
        'report.destination_x',
        'report.destination_y'
      ])
      .select([
        'report.id',
        'report.recorded_at',
        'report.destination_x',
        'report.destination_y',
        'report_spy.metadata_json',
        'report_spy.target_json'
      ])
      .where('report.player_id', '=', player_id)
      .where('report.type', '=', ReportType.SPY)
      .where(sql<boolean>`(report_spy.metadata_json->>'success')::boolean`, '=', true)
      .where(eb => eb.or(coordinates.map(({
        x, y
      }) => eb.and([
        eb('report.destination_x', '=', x),
        eb('report.destination_y', '=', y)
      ]))))
      .orderBy('report.destination_x')
      .orderBy('report.destination_y')
      .orderBy('report.recorded_at', 'desc')
      .execute()

    return rows.map(row => ({
      report_id: row.id,
      recorded_at: fromTimestampRequired(row.recorded_at),
      coordinates: {
        x: row.destination_x,
        y: row.destination_y
      },
      metadata: {
        ...(row.metadata_json as object),
        target: row.target_json as unknown as SpyTarget,
      } as ReportSpyMetadata,
    }))
  }

  async getSpyMetadataByReportId(report_id: string): Promise<ReportSpyMetadata | ReportSpyDetectedMetadata | null> {
    const row = await getReportSpyByReportId(this.db, report_id)
    if (!row) {
      return null
    }
    const metadata = row.metadata_json as Record<string, unknown>
    const spy_owner = metadata.spy_owner as Omit<ReportSpyDetectedMetadata['spy_owner'], 'id'> | undefined
    return {
      ...metadata,
      // `spy_detected`: the owner id comes from the row (reports written before slice 054 lack it in the JSON).
      ...(spy_owner ? {
        spy_owner: {
          ...spy_owner,
          id: row.spy_player_id
        }
      } : {}),
      target: row.target_json as SpyTarget,
    } as ReportSpyMetadata | ReportSpyDetectedMetadata
  }

  async createTradeReports(entries: TradeReportEntry[]): Promise<void> {
    await withTransaction(async () => {
      for (const entry of entries) {
        await this.create(entry.report)
        await this.db
          .insertInto('report_trade')
          .values({
            report_id: entry.report.id,
            trade_id: entry.trade_id,
            counterparty_player_id: entry.counterparty_player_id,
            metadata_json: JSON.stringify(entry.metadata),
          })
          .execute()
      }
    })
  }

  async createExpeditionReport({
    report,
    site_event_id,
    metadata,
  }: { report: ReportEntity, site_event_id: string, metadata: ReportExpeditionMetadata }): Promise<void> {
    await withTransaction(async () => {
      await this.create(report)
      await this.db
        .insertInto('report_expedition')
        .values({
          report_id: report.id,
          site_event_id,
          metadata_json: JSON.stringify(metadata),
        })
        .execute()
    })
  }

  async getExpeditionByReportId(report_id: string): Promise<{ site_event_id: string, metadata: ReportExpeditionMetadata } | null> {
    const row = await this.db
      .selectFrom('report_expedition')
      .select([
        'site_event_id',
        'metadata_json',
      ])
      .where('report_id', '=', report_id)
      .executeTakeFirst()
    if (!row) {
      return null
    }
    return {
      site_event_id: row.site_event_id,
      metadata: row.metadata_json as unknown as ReportExpeditionMetadata,
    }
  }

  async createRelicReport({
    report,
    copy_id,
    metadata,
  }: { report: ReportEntity, copy_id: string, metadata: ReportRelicMetadata }): Promise<void> {
    await withTransaction(async () => {
      await this.create(report)
      await this.db
        .insertInto('report_relic')
        .values({
          report_id: report.id,
          relic_code: metadata.relic.code,
          copy_id,
          metadata_json: JSON.stringify(metadata),
        })
        .execute()
    })
  }

  async getRelicByReportId(report_id: string): Promise<{ copy_id: string, metadata: ReportRelicMetadata } | null> {
    const row = await this.db
      .selectFrom('report_relic')
      .select([
        'copy_id',
        'metadata_json',
      ])
      .where('report_id', '=', report_id)
      .executeTakeFirst()
    if (!row) {
      return null
    }
    return {
      copy_id: row.copy_id,
      metadata: row.metadata_json as unknown as ReportRelicMetadata,
    }
  }

  async createGuildReport({
    report,
    job_id,
    metadata,
  }: { report: ReportEntity, job_id: string | null, metadata: ReportGuildMetadata }): Promise<void> {
    await withTransaction(async () => {
      await this.create(report)
      await this.db
        .insertInto('report_guild')
        .values({
          report_id: report.id,
          job_id,
          metadata_json: JSON.stringify(metadata),
        })
        .execute()
    })
  }

  async getGuildByReportId(report_id: string): Promise<{ job_id: string | null, metadata: ReportGuildMetadata } | null> {
    const row = await this.db
      .selectFrom('report_guild')
      .select([
        'job_id',
        'metadata_json',
      ])
      .where('report_id', '=', report_id)
      .executeTakeFirst()
    return row
      ? {
        job_id: row.job_id,
        metadata: row.metadata_json as unknown as ReportGuildMetadata,
      }
      : null
  }

  async createWorldEventReport({
    report,
    world_event_id,
    metadata,
  }: { report: ReportEntity, world_event_id: string, metadata: ReportWorldEventMetadata }): Promise<void> {
    await withTransaction(async () => {
      await this.create(report)
      await this.db
        .insertInto('report_world_event')
        .values({
          report_id: report.id,
          world_event_id,
          metadata_json: JSON.stringify(metadata),
        })
        .execute()
    })
  }

  async getWorldEventByReportId(report_id: string): Promise<{ world_event_id: string, metadata: ReportWorldEventMetadata } | null> {
    const row = await this.db
      .selectFrom('report_world_event')
      .select([
        'world_event_id',
        'metadata_json',
      ])
      .where('report_id', '=', report_id)
      .executeTakeFirst()
    return row
      ? {
        world_event_id: row.world_event_id,
        metadata: row.metadata_json as unknown as ReportWorldEventMetadata,
      }
      : null
  }

  async createCaravanReport({
    report,
    metadata,
  }: { report: ReportEntity, metadata: ReportCaravanMetadata }): Promise<void> {
    await withTransaction(async () => {
      await this.create(report)
      await this.db
        .insertInto('report_caravan')
        .values({
          report_id: report.id,
          world_event_id: metadata.world_event_id,
          resource: metadata.resource,
          lots_sold: metadata.lots_sold,
          price: metadata.price,
          water: metadata.water,
          unsold_lots: metadata.unsold_lots,
        })
        .execute()
    })
  }

  async createInterceptionReport({
    report,
    metadata,
  }: { report: ReportEntity, metadata: ReportInterceptionMetadata }): Promise<void> {
    await withTransaction(async () => {
      await this.create(report)
      await this.db
        .insertInto('report_interception')
        .values({
          report_id: report.id,
          outcome: metadata.outcome,
          target_owner_player_id: metadata.target_owner_player_id,
          x: metadata.x,
          y: metadata.y,
        })
        .execute()
    })
  }

  async getInterceptionByReportId(report_id: string): Promise<ReportInterceptionMetadata | null> {
    const row = await this.db
      .selectFrom('report_interception')
      .selectAll()
      .where('report_id', '=', report_id)
      .executeTakeFirst()
    return row
      ? {
        outcome: row.outcome as ReportInterceptionMetadata['outcome'],
        target_owner_player_id: row.target_owner_player_id,
        x: row.x,
        y: row.y,
      }
      : null
  }

  async getCaravanByReportId(report_id: string): Promise<ReportCaravanMetadata | null> {
    const row = await this.db
      .selectFrom('report_caravan')
      .selectAll()
      .where('report_id', '=', report_id)
      .executeTakeFirst()
    return row
      ? {
        world_event_id: row.world_event_id,
        resource: row.resource as ReportCaravanMetadata['resource'],
        lots_sold: row.lots_sold,
        price: row.price,
        water: row.water,
        unsold_lots: row.unsold_lots,
      }
      : null
  }

  async getTradeByReportId(report_id: string): Promise<{ counterparty_player_id: string, metadata: ReportTradeMetadata } | null> {
    const row = await this.db
      .selectFrom('report_trade')
      .select([
        'counterparty_player_id',
        'metadata_json'
      ])
      .where('report_id', '=', report_id)
      .executeTakeFirst()
    if (!row) {
      return null
    }
    return {
      counterparty_player_id: row.counterparty_player_id,
      metadata: row.metadata_json as unknown as ReportTradeMetadata,
    }
  }

  private async loadEntity(row: Selectable<DB['report']>): Promise<ReportEntity> {
    const troops = await this.db
      .selectFrom('report_troop')
      .select([
        'code',
        'count'
      ])
      .where('report_id', '=', row.id)
      .execute()

    return ReportEntity.create({
      id: row.id,
      player_id: row.player_id,
      type: row.type as ReportType,
      troops: troops.map(troop => ({
        code: troop.code as TroopCode,
        count: troop.count
      })),
      origin: {
        x: row.origin_x,
        y: row.origin_y
      },
      destination: {
        x: row.destination_x,
        y: row.destination_y
      },
      recorded_at: fromTimestampRequired(row.recorded_at),
      was_read: row.was_read,
      resources: {
        plastic: row.plastic,
        mushroom: row.mushroom,
        plasma: row.plasma,
        water: row.water,
      },
      remaining_resources: {
        plastic: row.remaining_plastic,
        mushroom: row.remaining_mushroom,
        plasma: row.remaining_plasma,
        water: row.remaining_water,
      },
    })
  }

  private async syncTroops(
    report_id: string,
    troops: { code: TroopCode; count: number }[]
  ): Promise<void> {
    await this.db
      .deleteFrom('report_troop')
      .where('report_id', '=', report_id)
      .execute()

    if (!troops.length) {
      return
    }

    await this.db
      .insertInto('report_troop')
      .values(troops.map(troop => ({
        report_id,
        code: troop.code,
        count: troop.count
      })))
      .execute()
  }

  protected buildFromRow(row: Selectable<DB['report']>): ReportEntity {
    return ReportEntity.create({
      id: row.id,
      player_id: row.player_id,
      type: row.type as ReportType,
      troops: [],
      origin: {
        x: row.origin_x,
        y: row.origin_y
      },
      destination: {
        x: row.destination_x,
        y: row.destination_y
      },
      recorded_at: fromTimestampRequired(row.recorded_at),
      was_read: row.was_read,
      resources: {
        plastic: row.plastic,
        mushroom: row.mushroom,
        plasma: row.plasma,
        water: row.water,
      },
      remaining_resources: {
        plastic: row.remaining_plastic,
        mushroom: row.remaining_mushroom,
        plasma: row.remaining_plasma,
        water: row.remaining_water,
      },
    })
  }

  protected toRow(entity: ReportEntity): Insertable<DB['report']> {
    return {
      id: entity.id,
      type: entity.type,
      player_id: entity.player_id,
      origin_x: entity.origin.x,
      origin_y: entity.origin.y,
      destination_x: entity.destination.x,
      destination_y: entity.destination.y,
      recorded_at: toTimestampRequired(entity.recorded_at),
      was_read: entity.was_read,
      plastic: entity.resources.plastic,
      mushroom: entity.resources.mushroom,
      plasma: entity.resources.plasma,
      remaining_plastic: entity.remaining_resources.plastic,
      remaining_mushroom: entity.remaining_resources.mushroom,
      remaining_plasma: entity.remaining_resources.plasma,
      water: entity.resources.water,
      remaining_water: entity.remaining_resources.water,
    }
  }
}
