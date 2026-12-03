import { getDatabase } from '#adapter/database/context'
import type { DB } from '#adapter/database/types'
import {
  fromTimestamp,
  fromTimestampRequired
} from '#adapter/database/repository/shared/time'
import {
  DockCounts,
  DockEntryRow,
  OnboardingPlayer,
  OnboardingRepository
} from '#app/port/repository/onboarding'
import {
  DockEntryCode,
  META_DOCK_BACKFILL_VERSION_COUNTER,
  TutorialOutcome,
  TutorialState
} from '#core/onboarding/constant'
import { META_BACKFILL_VERSION_COUNTER } from '#core/objective/counter'
import { PlayerError } from '#core/player/error'
import {
  Kysely,
  sql
} from 'kysely'

const toNumber = (value: unknown): number => Number(value ?? 0)

/** First steps (slice 066): `player_dock_entry` and the tutorial columns of `player`. */
export class PostgresOnboardingRepository implements OnboardingRepository {
  private get db(): Kysely<DB> {
    return getDatabase()
  }

  async getPlayer(player_id: string): Promise<OnboardingPlayer> {
    const row = await this.db
      .selectFrom('player')
      .select([
        'id',
        'name',
        'system_controlled',
        'created_at',
        'tutorial_state',
        'tutorial_closed_at',
        'tutorial_closed_step',
      ])
      .where('id', '=', player_id)
      .executeTakeFirst()
    if (!row) {
      throw new Error(PlayerError.NOT_FOUND)
    }
    return {
      id: row.id,
      name: row.name,
      system_controlled: row.system_controlled,
      created_at: fromTimestampRequired(row.created_at),
      tutorial_state: row.tutorial_state as TutorialState,
      tutorial_closed_at: fromTimestamp(row.tutorial_closed_at),
      tutorial_closed_step: row.tutorial_closed_step,
    }
  }

  async listDockEntries({ player_id }: { player_id: string }): Promise<DockEntryRow[]> {
    const rows = await this.db
      .selectFrom('player_dock_entry')
      .select([
        'entry',
        'revealed_at',
        'seen_at',
      ])
      .where('player_id', '=', player_id)
      .execute()
    return rows.map(row => ({
      entry: row.entry as DockEntryCode,
      revealed_at: fromTimestampRequired(row.revealed_at),
      seen_at: fromTimestamp(row.seen_at),
    }))
  }

  async insertDockEntries({
    player_id,
    entries,
    revealed_at,
    seen_at,
  }: { player_id: string, entries: DockEntryCode[], revealed_at: number, seen_at: number | null }): Promise<void> {
    if (entries.length === 0) {
      return
    }
    await this.db
      .insertInto('player_dock_entry')
      .values(entries.map(entry => ({
        player_id,
        entry,
        revealed_at: new Date(revealed_at),
        seen_at: seen_at === null ? null : new Date(seen_at),
      })))
      .onConflict(oc => oc.columns([
        'player_id',
        'entry',
      ]).doNothing())
      .execute()
  }

  async markDockEntrySeen({
    player_id,
    entry,
    at,
  }: { player_id: string, entry: DockEntryCode, at: number }): Promise<void> {
    await this.db
      .updateTable('player_dock_entry')
      .set({ seen_at: new Date(at) })
      .where('player_id', '=', player_id)
      .where('entry', '=', entry)
      .where('seen_at', 'is', null)
      .execute()
  }

  async closeTutorial({
    player_id,
    outcome,
    step,
    at,
  }: { player_id: string, outcome: TutorialOutcome, step: number, at: number }): Promise<void> {
    await this.db
      .updateTable('player')
      .set({
        tutorial_state: outcome,
        tutorial_closed_at: new Date(at),
        tutorial_closed_step: step,
      })
      .where('id', '=', player_id)
      .where('tutorial_state', '=', 'pending')
      .execute()
  }

  async readDockCounts({
    player_id,
    since,
    at,
  }: { player_id: string, since: number, at: number }): Promise<DockCounts> {
    const result = await sql<Record<keyof DockCounts, string | number | null>>`
      SELECT
        (SELECT coalesce(sum(count), 0) FROM defense WHERE player_id = ${player_id}) AS defenses_owned,
        (SELECT count(*) FROM movement WHERE player_id = ${player_id}) AS movements_in_progress,
        (SELECT count(*) FROM report WHERE player_id = ${player_id}) AS reports,
        (SELECT count(*) FROM mail WHERE recipient_id = ${player_id} AND delivered) AS letters_received,
        (SELECT count(*) FROM journal_fragment WHERE player_id = ${player_id}) AS journal_fragments,
        (SELECT count(*) FROM exchange_order WHERE player_id = ${player_id}) AS exchange_orders,
        (SELECT count(*) FROM alliance_invitation WHERE player_id = ${player_id} AND expires_at > ${new Date(at)}) AS alliance_invitations,
        (SELECT count(*) FROM world_event WHERE status IN ('announced', 'active')) AS world_events_now,
        (SELECT count(*) FROM world_event WHERE status = 'finished' AND coalesce(finished_at, ends_at) > ${new Date(since)}) AS world_events_ended
    `.execute(this.db)
    const row = result.rows[0]
    return {
      defenses_owned: toNumber(row?.defenses_owned),
      movements_in_progress: toNumber(row?.movements_in_progress),
      reports: toNumber(row?.reports),
      letters_received: toNumber(row?.letters_received),
      journal_fragments: toNumber(row?.journal_fragments),
      exchange_orders: toNumber(row?.exchange_orders),
      alliance_invitations: toNumber(row?.alliance_invitations),
      world_events_now: toNumber(row?.world_events_now),
      world_events_ended: toNumber(row?.world_events_ended),
    }
  }

  async listPlayersToBackfill({
    version,
    objective_version,
    after_id,
    limit,
  }: { version: number, objective_version: number, after_id: string | null, limit: number }): Promise<string[]> {
    let query = this.db
      .selectFrom('player')
      .leftJoin('player_counter as dock', join => join
        .onRef('dock.player_id', '=', 'player.id')
        .on('dock.code', '=', META_DOCK_BACKFILL_VERSION_COUNTER))
      .innerJoin('player_counter as objective', join => join
        .onRef('objective.player_id', '=', 'player.id')
        .on('objective.code', '=', META_BACKFILL_VERSION_COUNTER))
      .select('player.id')
      .where('player.system_controlled', '=', false)
      .where('objective.value', '>=', String(objective_version))
      .where(eb => eb.or([
        eb('dock.value', 'is', null),
        eb('dock.value', '<', String(version)),
      ]))
      .orderBy('player.id')
      .limit(limit)
    if (after_id) {
      query = query.where('player.id', '>', after_id)
    }
    const rows = await query.execute()
    return rows.map(row => row.id)
  }
}
