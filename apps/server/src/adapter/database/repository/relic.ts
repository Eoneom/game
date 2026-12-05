import { getDatabase } from '#adapter/database/context'
import type { DB } from '#adapter/database/types'
import {
  fromTimestamp,
  fromTimestampRequired,
  toTimestamp,
  toTimestampRequired,
} from '#adapter/database/repository/shared/time'
import { RelicRepository } from '#app/port/repository/relic'
import type { RelicCode } from '#core/journal/constant/arc'
import type {
  RelicAcquiredVia,
  RelicCopyRecord,
  RelicCopyState,
  RelicEffectRecord,
  RelicKnowledgeRecord,
  RelicKnowledgeSource,
  RelicStudyKind,
  RelicStudyRecord,
} from '#core/relic/type'
import type { Resource } from '#shared/resource'
import {
  Kysely,
  Selectable,
} from 'kysely'

const toKnowledge = (row: Selectable<DB['relic_knowledge']>): RelicKnowledgeRecord => ({
  player_id: row.player_id,
  relic_code: row.relic_code as RelicCode,
  power_id: row.power_id,
  revealed_at: fromTimestampRequired(row.revealed_at),
  source: row.source as RelicKnowledgeSource,
})

const toCopy = (row: Selectable<DB['relic_copy']>): RelicCopyRecord => ({
  id: row.id,
  relic_code: row.relic_code as RelicCode,
  copy_index: row.copy_index,
  state: row.state as RelicCopyState,
  dormant: row.dormant,
  player_id: row.player_id,
  city_id: row.city_id,
  acquired_at: fromTimestamp(row.acquired_at),
  acquired_via: row.acquired_via as RelicAcquiredVia | null,
  cooldowns: (row.cooldowns_json ?? {}) as Record<string, number>,
  last_transfer_at: fromTimestamp(row.last_transfer_at),
  rebuild_finishes_at: fromTimestamp(row.rebuild_finishes_at),
  rebuild_cost: row.rebuild_cost_json as Resource | null,
  transit_from_city_id: row.transit_from_city_id,
  transit_to_city_id: row.transit_to_city_id,
  transit_arrive_at: fromTimestamp(row.transit_arrive_at),
})

const toEffect = (row: Selectable<DB['relic_effect']>): RelicEffectRecord => ({
  id: row.id,
  copy_id: row.copy_id,
  power_id: row.power_id,
  player_id: row.player_id,
  city_id: row.city_id,
  target: row.target_x !== null && row.target_y !== null
    ? {
      x: row.target_x,
      y: row.target_y,
    }
    : null,
  started_at: fromTimestampRequired(row.started_at),
  ends_at: fromTimestampRequired(row.ends_at),
})

const toStudy = (row: Selectable<DB['relic_study']>): RelicStudyRecord => ({
  id: row.id,
  copy_id: row.copy_id,
  city_id: row.city_id,
  player_id: row.player_id,
  kind: row.kind as RelicStudyKind,
  cost: row.cost_json as unknown as Resource,
  started_at: fromTimestampRequired(row.started_at),
  finishes_at: fromTimestampRequired(row.finishes_at),
})

export class PostgresRelicRepository implements RelicRepository {
  private get db(): Kysely<DB> {
    return getDatabase()
  }

  async listCopies(): Promise<RelicCopyRecord[]> {
    const rows = await this.db.selectFrom('relic_copy').selectAll().orderBy('relic_code').orderBy('copy_index').execute()
    return rows.map(toCopy)
  }

  async listByPlayer({ player_id }: { player_id: string }): Promise<RelicCopyRecord[]> {
    const rows = await this.db.selectFrom('relic_copy').selectAll()
      .where('player_id', '=', player_id)
      .where('state', '<>', 'unclaimed')
      .orderBy('acquired_at')
      .execute()
    return rows.map(toCopy)
  }

  async listByPlayerIds(player_ids: string[]): Promise<RelicCopyRecord[]> {
    if (player_ids.length === 0) {
      return []
    }
    const rows = await this.db.selectFrom('relic_copy').selectAll()
      .where('player_id', 'in', player_ids)
      .where('state', '<>', 'unclaimed')
      .orderBy('acquired_at')
      .execute()
    return rows.map(toCopy)
  }

  async listByCity({ city_id }: { city_id: string }): Promise<RelicCopyRecord[]> {
    const rows = await this.db.selectFrom('relic_copy').selectAll()
      .where('city_id', '=', city_id)
      .where('state', 'in', [
        'held',
        'reserved',
      ])
      .execute()
    return rows.map(toCopy)
  }

  async getById(copy_id: string): Promise<RelicCopyRecord | null> {
    const row = await this.db.selectFrom('relic_copy').selectAll().where('id', '=', copy_id).executeTakeFirst()
    return row ? toCopy(row) : null
  }

  async getForUpdate(copy_id: string): Promise<RelicCopyRecord | null> {
    const row = await this.db.selectFrom('relic_copy').selectAll().where('id', '=', copy_id).forUpdate().executeTakeFirst()
    return row ? toCopy(row) : null
  }

  async lockByPlayer({ player_id }: { player_id: string }): Promise<RelicCopyRecord[]> {
    const rows = await this.db.selectFrom('relic_copy').selectAll()
      .where('player_id', '=', player_id)
      .where('state', '<>', 'unclaimed')
      .forUpdate()
      .execute()
    return rows.map(toCopy)
  }

  async lockByCity({ city_id }: { city_id: string }): Promise<RelicCopyRecord[]> {
    const rows = await this.db.selectFrom('relic_copy').selectAll()
      .where('city_id', '=', city_id)
      .where('state', 'in', [
        'held',
        'reserved',
      ])
      .orderBy('relic_code')
      .forUpdate()
      .execute()
    return rows.map(toCopy)
  }

  async claimUnclaimed({ relic_code }: { relic_code: RelicCode }): Promise<RelicCopyRecord | null> {
    const row = await this.db.selectFrom('relic_copy').selectAll()
      .where('relic_code', '=', relic_code)
      .where('state', '=', 'unclaimed')
      .orderBy('copy_index')
      .limit(1)
      .forUpdate()
      .skipLocked()
      .executeTakeFirst()
    return row ? toCopy(row) : null
  }

  async insertMissingCopies(rows: Pick<RelicCopyRecord, 'relic_code' | 'copy_index' | 'dormant'>[]): Promise<number> {
    if (rows.length === 0) {
      return 0
    }
    const inserted = await this.db
      .insertInto('relic_copy')
      .values(rows.map(row => ({
        relic_code: row.relic_code,
        copy_index: row.copy_index,
        dormant: row.dormant,
        state: 'unclaimed',
      })))
      .onConflict(oc => oc.columns([
        'relic_code',
        'copy_index',
      ]).doNothing())
      .returning('id')
      .execute()
    return inserted.length
  }

  async update(copy: RelicCopyRecord): Promise<void> {
    await this.db
      .updateTable('relic_copy')
      .set({
        state: copy.state,
        dormant: copy.dormant,
        player_id: copy.player_id,
        city_id: copy.city_id,
        acquired_at: toTimestamp(copy.acquired_at),
        acquired_via: copy.acquired_via,
        cooldowns_json: JSON.stringify(copy.cooldowns),
        last_transfer_at: toTimestamp(copy.last_transfer_at),
        rebuild_finishes_at: toTimestamp(copy.rebuild_finishes_at),
        rebuild_cost_json: copy.rebuild_cost ? JSON.stringify(copy.rebuild_cost) : null,
        transit_from_city_id: copy.transit_from_city_id,
        transit_to_city_id: copy.transit_to_city_id,
        transit_arrive_at: toTimestamp(copy.transit_arrive_at),
      })
      .where('id', '=', copy.id)
      .execute()
  }

  async createEffect(effect: RelicEffectRecord): Promise<void> {
    await this.db
      .insertInto('relic_effect')
      .values({
        id: effect.id,
        copy_id: effect.copy_id,
        power_id: effect.power_id,
        player_id: effect.player_id,
        city_id: effect.city_id,
        target_x: effect.target?.x ?? null,
        target_y: effect.target?.y ?? null,
        started_at: toTimestampRequired(effect.started_at),
        ends_at: toTimestampRequired(effect.ends_at),
      })
      .execute()
  }

  async listLiveEffects({
    player_id,
    at,
  }: { player_id: string, at: number }): Promise<RelicEffectRecord[]> {
    const rows = await this.db.selectFrom('relic_effect').selectAll()
      .where('player_id', '=', player_id)
      .where('ends_at', '>', new Date(at))
      .execute()
    return rows.map(toEffect)
  }

  async listLiveEffectsByPlayerIds({
    player_ids,
    at,
  }: { player_ids: string[], at: number }): Promise<RelicEffectRecord[]> {
    if (player_ids.length === 0) {
      return []
    }
    const rows = await this.db.selectFrom('relic_effect').selectAll()
      .where('player_id', 'in', player_ids)
      .where('ends_at', '>', new Date(at))
      .execute()
    return rows.map(toEffect)
  }

  async listLiveEffectsByCopy({
    copy_id,
    at,
  }: { copy_id: string, at: number }): Promise<RelicEffectRecord[]> {
    const rows = await this.db.selectFrom('relic_effect').selectAll()
      .where('copy_id', '=', copy_id)
      .where('ends_at', '>', new Date(at))
      .execute()
    return rows.map(toEffect)
  }

  async getEffect(effect_id: string): Promise<RelicEffectRecord | null> {
    const row = await this.db.selectFrom('relic_effect').selectAll().where('id', '=', effect_id).executeTakeFirst()
    return row ? toEffect(row) : null
  }

  async deleteEffectsByCopy(copy_id: string): Promise<void> {
    await this.db.deleteFrom('relic_effect').where('copy_id', '=', copy_id).execute()
  }

  async listKnowledge({ player_id }: { player_id: string }): Promise<RelicKnowledgeRecord[]> {
    const rows = await this.db.selectFrom('relic_knowledge').selectAll().where('player_id', '=', player_id).execute()
    return rows.map(toKnowledge)
  }

  async listKnowledgeByPlayerIds(player_ids: string[]): Promise<RelicKnowledgeRecord[]> {
    if (player_ids.length === 0) {
      return []
    }
    const rows = await this.db.selectFrom('relic_knowledge').selectAll().where('player_id', 'in', player_ids).execute()
    return rows.map(toKnowledge)
  }

  async addKnowledge(record: RelicKnowledgeRecord): Promise<boolean> {
    const rows = await this.db
      .insertInto('relic_knowledge')
      .values({
        player_id: record.player_id,
        relic_code: record.relic_code,
        power_id: record.power_id,
        revealed_at: toTimestampRequired(record.revealed_at),
        source: record.source,
      })
      .onConflict(oc => oc.columns([
        'player_id',
        'relic_code',
        'power_id',
      ]).doNothing())
      .returning('power_id')
      .execute()
    return rows.length > 0
  }

  async listSeen({ player_id }: { player_id: string }): Promise<RelicCode[]> {
    const rows = await this.db.selectFrom('relic_seen').select('relic_code').where('player_id', '=', player_id).execute()
    return rows.map(row => row.relic_code as RelicCode)
  }

  async addSeen({
    player_id,
    relic_code,
    seen_at,
  }: { player_id: string, relic_code: RelicCode, seen_at: number }): Promise<void> {
    await this.db
      .insertInto('relic_seen')
      .values({
        player_id,
        relic_code,
        seen_at: toTimestampRequired(seen_at),
      })
      .onConflict(oc => oc.columns([
        'player_id',
        'relic_code',
      ]).doNothing())
      .execute()
  }

  async createStudy(study: RelicStudyRecord): Promise<void> {
    await this.db
      .insertInto('relic_study')
      .values({
        id: study.id,
        copy_id: study.copy_id,
        city_id: study.city_id,
        player_id: study.player_id,
        kind: study.kind,
        cost_json: JSON.stringify(study.cost),
        started_at: toTimestampRequired(study.started_at),
        finishes_at: toTimestampRequired(study.finishes_at),
      })
      .execute()
  }

  async getStudyById(study_id: string): Promise<RelicStudyRecord | null> {
    const row = await this.db.selectFrom('relic_study').selectAll().where('id', '=', study_id).executeTakeFirst()
    return row ? toStudy(row) : null
  }

  async getStudyByCity(city_id: string): Promise<RelicStudyRecord | null> {
    const row = await this.db.selectFrom('relic_study').selectAll().where('city_id', '=', city_id).executeTakeFirst()
    return row ? toStudy(row) : null
  }

  async getStudyByCopy(copy_id: string): Promise<RelicStudyRecord | null> {
    const row = await this.db.selectFrom('relic_study').selectAll().where('copy_id', '=', copy_id).executeTakeFirst()
    return row ? toStudy(row) : null
  }

  async listStudies(): Promise<RelicStudyRecord[]> {
    const rows = await this.db.selectFrom('relic_study').selectAll().execute()
    return rows.map(toStudy)
  }

  async deleteStudy(study_id: string): Promise<void> {
    await this.db.deleteFrom('relic_study').where('id', '=', study_id).execute()
  }

  async hasFiredWorldTrigger({
    copy_id,
    power_id,
    player_id,
  }: { copy_id: string, power_id: string, player_id: string }): Promise<boolean> {
    const row = await this.db.selectFrom('relic_world_trigger').select('copy_id')
      .where('copy_id', '=', copy_id)
      .where('power_id', '=', power_id)
      .where('player_id', '=', player_id)
      .executeTakeFirst()
    return Boolean(row)
  }

  async recordWorldTrigger({
    copy_id,
    power_id,
    player_id,
    fired_at,
  }: { copy_id: string, power_id: string, player_id: string, fired_at: number }): Promise<void> {
    await this.db
      .insertInto('relic_world_trigger')
      .values({
        copy_id,
        power_id,
        player_id,
        fired_at: toTimestampRequired(fired_at),
      })
      .onConflict(oc => oc.columns([
        'copy_id',
        'power_id',
        'player_id',
      ]).doNothing())
      .execute()
  }
}
