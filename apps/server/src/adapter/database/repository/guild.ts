import { getDatabase } from '#adapter/database/context'
import {
  fromTimestamp,
  fromTimestampRequired,
  toTimestamp,
  toTimestampRequired,
} from '#adapter/database/repository/shared/time'
import type { DB } from '#adapter/database/types'
import type {
  GuildJobFilter,
  GuildRepository,
} from '#app/port/repository/guild'
import type { FactionCode } from '#core/faction/constant/code'
import type {
  GuildCode,
  GuildJobStatus,
  GuildServiceCode,
} from '#core/guild/constant/code'
import { GuildError } from '#core/guild/error'
import {
  EMPTY_GUILD_PLAYER_STATE,
  type GuildJob,
  type GuildJobParams,
  type GuildJobWaiting,
  type GuildMembership,
  type GuildPlayerState,
  type GuildStrikes,
} from '#core/guild/type'
import { PlayerError } from '#core/player/error'
import type { Resource } from '#shared/resource'
import {
  type SelectQueryBuilder,
  type Selectable,
  sql,
} from 'kysely'

const toMembership = (row: Pick<Selectable<DB['player']>, 'id' | 'faction_code' | 'system_controlled' | 'guild_code' | 'guild_joined_at'
  | 'guild_left_at' | 'guild_change_count' | 'guild_boost_steps' | 'guild_strikes_json' | 'guild_state_json'>): GuildMembership => {
  const strikes = (row.guild_strikes_json ?? {}) as Partial<GuildStrikes>
  return {
    player_id: row.id,
    faction_code: row.faction_code as FactionCode,
    system_controlled: row.system_controlled,
    guild_code: row.guild_code as GuildCode | null,
    joined_at: fromTimestamp(row.guild_joined_at),
    left_at: fromTimestamp(row.guild_left_at),
    change_count: row.guild_change_count,
    boost_steps: row.guild_boost_steps,
    strikes: {
      at: strikes.at ?? [],
      ban_until: strikes.ban_until ?? null,
    },
    state: {
      ...EMPTY_GUILD_PLAYER_STATE,
      ...(row.guild_state_json ?? {}) as Partial<GuildPlayerState>,
    },
  }
}

const toJob = (row: Selectable<DB['guild_job']>): GuildJob => ({
  id: row.id,
  faction_code: row.faction_code as FactionCode,
  guild_code: row.guild_code as GuildCode,
  service_code: row.service_code as GuildServiceCode,
  requester_id: row.requester_id,
  taker_id: row.taker_id,
  status: row.status as GuildJobStatus,
  params: row.params_json as unknown as GuildJobParams,
  reward_water: row.reward_water,
  escrow: row.escrow_json as unknown as Resource,
  payer_city_id: row.payer_city_id,
  posted_at: fromTimestampRequired(row.posted_at),
  taken_at: fromTimestamp(row.taken_at),
  deadline_at: fromTimestamp(row.deadline_at),
  resolved_at: fromTimestamp(row.resolved_at),
  waiting_for: (row.waiting_for_json ?? {}) as GuildJobWaiting,
})

const jobValues = (job: GuildJob) => ({
  faction_code: job.faction_code,
  guild_code: job.guild_code,
  service_code: job.service_code,
  requester_id: job.requester_id,
  taker_id: job.taker_id,
  status: job.status,
  params_json: JSON.stringify(job.params),
  reward_water: job.reward_water,
  escrow_json: JSON.stringify(job.escrow),
  payer_city_id: job.payer_city_id,
  posted_at: toTimestampRequired(job.posted_at),
  taken_at: toTimestamp(job.taken_at),
  deadline_at: toTimestamp(job.deadline_at),
  resolved_at: toTimestamp(job.resolved_at),
  waiting_for_json: JSON.stringify(job.waiting_for),
})

const MEMBERSHIP_COLUMNS = [
  'id',
  'faction_code',
  'system_controlled',
  'guild_code',
  'guild_joined_at',
  'guild_left_at',
  'guild_change_count',
  'guild_boost_steps',
  'guild_strikes_json',
  'guild_state_json',
] as const

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const applyFilter = <Q extends SelectQueryBuilder<DB, 'guild_job', any>>(query: Q, filter: GuildJobFilter): Q => {
  let result = query
  if (filter.faction_code) {
    result = result.where('faction_code', '=', filter.faction_code) as Q
  }
  if (filter.guild_code) {
    result = result.where('guild_code', '=', filter.guild_code) as Q
  }
  if (filter.statuses && filter.statuses.length > 0) {
    result = result.where('status', 'in', filter.statuses) as Q
  }
  if (filter.requester_id) {
    result = result.where('requester_id', '=', filter.requester_id) as Q
  }
  if (filter.taker_id) {
    result = result.where('taker_id', '=', filter.taker_id) as Q
  }
  if (filter.service_codes && filter.service_codes.length > 0) {
    result = result.where('service_code', 'in', filter.service_codes) as Q
  }
  return result
}

export class PostgresGuildRepository implements GuildRepository {
  async getMembership(player_id: string): Promise<GuildMembership> {
    const row = await getDatabase()
      .selectFrom('player')
      .select(MEMBERSHIP_COLUMNS)
      .where('id', '=', player_id)
      .executeTakeFirst()
    if (!row) {
      throw new Error(PlayerError.NOT_FOUND)
    }
    return toMembership(row)
  }

  async listMemberships(player_ids: string[]): Promise<GuildMembership[]> {
    if (player_ids.length === 0) {
      return []
    }
    const rows = await getDatabase()
      .selectFrom('player')
      .select(MEMBERSHIP_COLUMNS)
      .where('id', 'in', player_ids)
      .execute()
    return rows.map(toMembership)
  }

  async saveMembership(membership: GuildMembership): Promise<void> {
    await getDatabase()
      .updateTable('player')
      .set({
        guild_code: membership.guild_code,
        guild_joined_at: toTimestamp(membership.joined_at),
        guild_left_at: toTimestamp(membership.left_at),
        guild_change_count: membership.change_count,
        guild_boost_steps: membership.boost_steps,
        guild_strikes_json: JSON.stringify(membership.strikes),
        guild_state_json: JSON.stringify(membership.state),
      })
      .where('id', '=', membership.player_id)
      .execute()
  }

  async listMembers({
    faction_code,
    guild_code,
  }: { faction_code?: FactionCode, guild_code?: GuildCode }): Promise<GuildMembership[]> {
    let query = getDatabase()
      .selectFrom('player')
      .select(MEMBERSHIP_COLUMNS)
      .where('guild_code', 'is not', null)
    if (faction_code) {
      query = query.where('faction_code', '=', faction_code)
    }
    if (guild_code) {
      query = query.where('guild_code', '=', guild_code)
    }
    const rows = await query.orderBy('guild_joined_at', 'asc').execute()
    return rows.map(toMembership)
  }

  async fadeBoosts(): Promise<{ player_id: string, boost_steps: number }[]> {
    const rows = await getDatabase()
      .updateTable('player')
      .set({ guild_boost_steps: sql<number>`guild_boost_steps - 1` })
      .where('guild_boost_steps', '>', 0)
      .returning([
        'id',
        'guild_boost_steps',
      ])
      .execute()
    return rows.map(row => ({
      player_id: row.id,
      boost_steps: row.guild_boost_steps,
    }))
  }

  async createJob(job: GuildJob): Promise<void> {
    await getDatabase()
      .insertInto('guild_job')
      .values({
        id: job.id,
        ...jobValues(job),
      })
      .execute()
  }

  async saveJob(job: GuildJob): Promise<void> {
    await getDatabase()
      .updateTable('guild_job')
      .set(jobValues(job))
      .where('id', '=', job.id)
      .execute()
  }

  async getJob(id: string): Promise<GuildJob> {
    const row = await getDatabase()
      .selectFrom('guild_job')
      .selectAll()
      .where('id', '=', id)
      .forUpdate()
      .executeTakeFirst()
    if (!row) {
      throw new Error(GuildError.JOB_NOT_FOUND)
    }
    return toJob(row)
  }

  async listJobs(filter: GuildJobFilter): Promise<GuildJob[]> {
    let query = applyFilter(getDatabase().selectFrom('guild_job').selectAll(), filter).orderBy('posted_at', 'desc')
    if (filter.limit) {
      query = query.limit(filter.limit)
    }
    const rows = await query.execute()
    return rows.map(toJob)
  }

  async countJobs(filter: GuildJobFilter): Promise<number> {
    const row = await applyFilter(getDatabase().selectFrom('guild_job').select(sql<string>`count(*)`.as('count')), filter)
      .executeTakeFirst()
    return Number(row?.count ?? 0)
  }

  async listDue({
    at,
    expired_before,
  }: { at: number, expired_before: number }): Promise<GuildJob[]> {
    const rows = await getDatabase()
      .selectFrom('guild_job')
      .selectAll()
      .where(eb => eb.or([
        eb.and([
          eb('status', '=', 'taken'),
          eb('deadline_at', '<=', toTimestampRequired(at)),
        ]),
        eb.and([
          eb('status', '=', 'open'),
          eb('posted_at', '<=', toTimestampRequired(expired_before)),
        ]),
      ]))
      .execute()
    return rows.map(toJob)
  }

  async countExpeditions({
    site_id,
    player_id,
  }: { site_id: string, player_id: string }): Promise<number> {
    const row = await getDatabase()
      .selectFrom('site_event')
      .select(sql<string>`count(*)`.as('count'))
      .where('site_id', '=', site_id)
      .where('player_id', '=', player_id)
      .executeTakeFirst()
    return Number(row?.count ?? 0)
  }

  async listRaisedCodes(city_id: string): Promise<string[]> {
    const rows = await getDatabase()
      .selectFrom('building')
      .select('code')
      .where('city_id', '=', city_id)
      .where('raised', '=', true)
      .execute()
    return rows.map(row => row.code)
  }

  async setRaised({
    city_id,
    code,
  }: { city_id: string, code: string }): Promise<void> {
    await getDatabase()
      .updateTable('building')
      .set({ raised: true })
      .where('city_id', '=', city_id)
      .where('code', '=', code)
      .execute()
  }

  async layRoad({
    cell_ids,
    road_flag,
  }: { cell_ids: string[], road_flag: number }): Promise<number> {
    if (cell_ids.length > 0) {
      await getDatabase()
        .updateTable('cell')
        .set({ features: sql<number>`features | ${road_flag}` })
        .where('id', 'in', cell_ids)
        .execute()
    }
    const row = await getDatabase()
      .updateTable('world')
      .set({ road_revision: sql<number>`road_revision + 1` })
      .returning('road_revision')
      .executeTakeFirst()
    return row?.road_revision ?? 0
  }

  async getRoadRevision(): Promise<number> {
    const row = await getDatabase()
      .selectFrom('world')
      .select('road_revision')
      .executeTakeFirst()
    return row?.road_revision ?? 0
  }
}
