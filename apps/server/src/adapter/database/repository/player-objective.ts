import { getDatabase } from '#adapter/database/context'
import type { DB } from '#adapter/database/types'
import {
  fromTimestamp,
  fromTimestampRequired,
  toTimestamp,
  toTimestampRequired
} from '#adapter/database/repository/shared/time'
import {
  GuideFunnelEntry,
  NewPlayerObjective,
  PlayerObjectiveRepository,
  TaskCompletionEntry
} from '#app/port/repository/player-objective'
import {
  ObjectiveKind,
  ObjectiveReward,
  ObjectiveStatus,
  PlayerObjective
} from '#core/objective/type'
import {
  Kysely,
  Selectable,
  sql
} from 'kysely'

const toObjective = (row: Selectable<DB['player_objective']>): PlayerObjective => ({
  id: row.id,
  player_id: row.player_id,
  kind: row.kind as ObjectiveKind,
  code: row.code,
  period_key: row.period_key,
  baseline: Number(row.baseline),
  target: Number(row.target),
  status: row.status as ObjectiveStatus,
  reward: (row.reward_json ?? {}) as ObjectiveReward,
  world_event_id: row.world_event_id,
  rerolled: row.rerolled,
  backfilled: row.backfilled,
  assigned_at: fromTimestampRequired(row.assigned_at),
  completed_at: fromTimestamp(row.completed_at),
  claimed_at: fromTimestamp(row.claimed_at),
  expires_at: fromTimestamp(row.expires_at),
})

export class PostgresPlayerObjectiveRepository implements PlayerObjectiveRepository {
  private get db(): Kysely<DB> {
    return getDatabase()
  }

  async create(objective: NewPlayerObjective): Promise<string | null> {
    const row = await this.db
      .insertInto('player_objective')
      .values({
        player_id: objective.player_id,
        kind: objective.kind,
        code: objective.code,
        period_key: objective.period_key,
        baseline: objective.baseline,
        target: objective.target,
        status: objective.status,
        reward_json: JSON.stringify(objective.reward),
        world_event_id: objective.world_event_id,
        rerolled: objective.rerolled,
        backfilled: objective.backfilled,
        assigned_at: toTimestampRequired(objective.assigned_at),
        completed_at: toTimestamp(objective.completed_at),
        claimed_at: toTimestamp(objective.claimed_at),
        expires_at: toTimestamp(objective.expires_at),
      })
      .onConflict(oc => oc.doNothing())
      .returning('id')
      .executeTakeFirst()
    return row?.id ?? null
  }

  async getById(id: string): Promise<PlayerObjective | null> {
    const row = await this.db
      .selectFrom('player_objective')
      .selectAll()
      .where('id', '=', id)
      .executeTakeFirst()
    return row ? toObjective(row) : null
  }

  async listByPlayer({
    player_id,
    kinds,
    statuses,
    period_keys,
  }: {
    player_id: string
    kinds?: ObjectiveKind[]
    statuses?: ObjectiveStatus[]
    period_keys?: string[]
  }): Promise<PlayerObjective[]> {
    let query = this.db
      .selectFrom('player_objective')
      .selectAll()
      .where('player_id', '=', player_id)
    if (kinds) {
      if (kinds.length === 0) {
        return []
      }
      query = query.where('kind', 'in', kinds)
    }
    if (statuses) {
      if (statuses.length === 0) {
        return []
      }
      query = query.where('status', 'in', statuses)
    }
    if (period_keys) {
      if (period_keys.length === 0) {
        return []
      }
      query = query.where('period_key', 'in', period_keys)
    }
    const rows = await query.orderBy('assigned_at').orderBy('id').execute()
    return rows.map(toObjective)
  }

  async transition({
    id,
    from,
    to,
    at,
    reward,
    backfilled,
  }: {
    id: string
    from: ObjectiveStatus[]
    to: ObjectiveStatus
    at: number
    reward?: ObjectiveReward
    backfilled?: boolean
  }): Promise<boolean> {
    const timestamp = toTimestampRequired(at)
    const result = await this.db
      .updateTable('player_objective')
      .set({
        status: to,
        ...(to === 'completed' ? { completed_at: timestamp } : {}),
        ...(to === 'claimed' ? {
          claimed_at: timestamp,
          completed_at: sql<Date>`coalesce(completed_at, ${timestamp})`,
        } : {}),
        ...(reward !== undefined ? { reward_json: JSON.stringify(reward) } : {}),
        ...(backfilled !== undefined ? { backfilled } : {}),
      })
      .where('id', '=', id)
      .where('status', 'in', from)
      .executeTakeFirst()
    return Number(result.numUpdatedRows) > 0
  }

  async expireTasks({
    player_id,
    kind,
    period_key,
  }: { player_id: string, kind: 'daily' | 'weekly', period_key: string }): Promise<void> {
    await this.db
      .updateTable('player_objective')
      .set({ status: 'expired' })
      .where('player_id', '=', player_id)
      .where('kind', '=', kind)
      .where('status', 'in', [
        'active',
        'completed',
      ])
      .where('period_key', '!=', period_key)
      .execute()
  }

  async expireOverdue({
    player_id,
    at,
  }: { player_id: string, at: number }): Promise<void> {
    await this.db
      .updateTable('player_objective')
      .set({ status: 'expired' })
      .where('player_id', '=', player_id)
      .where('status', 'in', [
        'active',
        'completed',
      ])
      .where('expires_at', 'is not', null)
      .where('expires_at', '<=', toTimestampRequired(at))
      .execute()
  }

  async delete(id: string): Promise<void> {
    await this.db.deleteFrom('player_objective').where('id', '=', id).execute()
  }

  async deleteTasks({
    player_id,
    period_keys,
  }: { player_id: string, period_keys: string[] }): Promise<void> {
    if (period_keys.length === 0) {
      return
    }
    await this.db
      .deleteFrom('player_objective')
      .where('player_id', '=', player_id)
      .where('kind', 'in', [
        'daily',
        'weekly',
      ])
      .where('period_key', 'in', period_keys)
      .execute()
  }

  async guideFunnel(): Promise<GuideFunnelEntry[]> {
    const rows = await this.db
      .selectFrom('player_objective')
      .select(({ fn }) => [
        'code',
        fn.countAll<string>().as('players'),
      ])
      .where('kind', '=', 'guide')
      .where('status', 'in', [
        'active',
        'completed',
      ])
      .groupBy('code')
      .execute()
    return rows.map(row => ({
      code: row.code,
      players: Number(row.players),
    }))
  }

  async taskCompletionSince({ since }: { since: number }): Promise<TaskCompletionEntry[]> {
    const rows = await this.db
      .selectFrom('player_objective')
      .select(({ fn }) => [
        'code',
        fn.countAll<string>().as('assigned'),
        sql<string>`count(*) FILTER (WHERE completed_at IS NOT NULL)`.as('completed'),
      ])
      .where('kind', 'in', [
        'daily',
        'weekly',
      ])
      .where('assigned_at', '>=', toTimestampRequired(since))
      .groupBy('code')
      .orderBy('code')
      .execute()
    return rows.map(row => ({
      code: row.code,
      assigned: Number(row.assigned),
      completed: Number(row.completed),
    }))
  }
}
