import { getDatabase } from '#adapter/database/context'
import type { DB } from '#adapter/database/types'
import {
  fromTimestamp,
  fromTimestampRequired,
  toTimestamp,
  toTimestampRequired,
} from '#adapter/database/repository/shared/time'
import { SiteEventRepository } from '#app/port/repository/site-event'
import type {
  ChoiceBy,
  SiteEventOutcomeRecord,
  SiteEventRecord,
  SiteEventStatus,
} from '#core/expedition/record'
import type { TroopProfile } from '#core/expedition/type'
import type { SiteSnapshot } from '#core/site/type'
import {
  Kysely,
  Selectable,
  sql,
} from 'kysely'

const toRecord = (row: Selectable<DB['site_event']>): SiteEventRecord => ({
  id: row.id,
  player_id: row.player_id,
  site_id: row.site_id,
  site: row.site_snapshot_json as unknown as SiteSnapshot,
  movement_id: row.movement_id,
  event_id: row.event_id,
  seed: Number(row.seed),
  profile: row.profile_json as unknown as TroopProfile,
  status: row.status as SiteEventStatus,
  default_choice_id: row.default_choice_id,
  choice_id: row.choice_id,
  choice_by: row.choice_by as ChoiceBy | null,
  outcome: row.outcome_json as unknown as SiteEventOutcomeRecord | null,
  created_at: fromTimestampRequired(row.created_at),
  expires_at: fromTimestampRequired(row.expires_at),
  resolved_at: fromTimestamp(row.resolved_at),
})

export class PostgresSiteEventRepository implements SiteEventRepository {
  private get db(): Kysely<DB> {
    return getDatabase()
  }

  async create(record: SiteEventRecord): Promise<void> {
    await this.db
      .insertInto('site_event')
      .values({
        id: record.id,
        player_id: record.player_id,
        site_id: record.site_id,
        site_snapshot_json: JSON.stringify(record.site),
        movement_id: record.movement_id,
        event_id: record.event_id,
        seed: record.seed,
        profile_json: JSON.stringify(record.profile),
        status: record.status,
        default_choice_id: record.default_choice_id,
        choice_id: record.choice_id,
        choice_by: record.choice_by,
        outcome_json: record.outcome ? JSON.stringify(record.outcome) : null,
        created_at: toTimestampRequired(record.created_at),
        expires_at: toTimestampRequired(record.expires_at),
        resolved_at: toTimestamp(record.resolved_at),
      })
      .execute()
  }

  async getById(id: string): Promise<SiteEventRecord | null> {
    const row = await this.db.selectFrom('site_event').selectAll().where('id', '=', id).executeTakeFirst()
    return row ? toRecord(row) : null
  }

  async getForUpdate(id: string): Promise<SiteEventRecord | null> {
    const row = await this.db.selectFrom('site_event').selectAll().where('id', '=', id).forUpdate().executeTakeFirst()
    return row ? toRecord(row) : null
  }

  async update(record: SiteEventRecord): Promise<void> {
    await this.db
      .updateTable('site_event')
      .set({
        status: record.status,
        choice_id: record.choice_id,
        choice_by: record.choice_by,
        outcome_json: record.outcome ? JSON.stringify(record.outcome) : null,
        resolved_at: toTimestamp(record.resolved_at),
        movement_id: record.movement_id,
        site_id: record.site_id,
      })
      .where('id', '=', record.id)
      .execute()
  }

  async listPendingByPlayer({ player_id }: { player_id: string }): Promise<SiteEventRecord[]> {
    const rows = await this.db
      .selectFrom('site_event')
      .selectAll()
      .where('player_id', '=', player_id)
      .where('status', '=', 'pending')
      .orderBy('expires_at', 'asc')
      .execute()
    return rows.map(toRecord)
  }

  async listPendingBySite({ site_id }: { site_id: string }): Promise<SiteEventRecord[]> {
    const rows = await this.db
      .selectFrom('site_event')
      .selectAll()
      .where('site_id', '=', site_id)
      .where('status', '=', 'pending')
      .execute()
    return rows.map(toRecord)
  }

  async listRecentEventIds({
    player_id,
    site_type,
    limit,
  }: { player_id: string, site_type: string, limit: number }): Promise<string[]> {
    const rows = await this.db
      .selectFrom('site_event')
      .select('event_id')
      .where('player_id', '=', player_id)
      .where('status', '<>', 'pending')
      .where(sql<string>`site_snapshot_json->>'type'`, '=', site_type)
      .orderBy('resolved_at', 'desc')
      .limit(limit)
      .execute()
    return rows.map(row => row.event_id)
  }

  async hasResolvedChainStep({
    player_id,
    chain_id,
    step,
  }: { player_id: string, chain_id: string, step: number }): Promise<boolean> {
    const row = await this.db
      .selectFrom('site_event')
      .select('id')
      .where('player_id', '=', player_id)
      .where('status', '<>', 'pending')
      .where(sql<string>`site_snapshot_json->>'chain_id'`, '=', chain_id)
      .where(sql<string>`site_snapshot_json->>'chain_step'`, '=', String(step))
      .executeTakeFirst()
    return Boolean(row)
  }

  async countPending(): Promise<number> {
    const row = await this.db
      .selectFrom('site_event')
      .select(({ fn }) => fn.countAll<number>().as('count'))
      .where('status', '=', 'pending')
      .executeTakeFirstOrThrow()
    return Number(row.count)
  }
}
