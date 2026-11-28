import { getDatabase } from '#adapter/database/context'
import type { DB } from '#adapter/database/types'
import {
  fromTimestamp,
  fromTimestampRequired,
  toTimestamp,
  toTimestampRequired,
} from '#adapter/database/repository/shared/time'
import { JournalRepository } from '#app/port/repository/journal'
import type { ChainId } from '#core/journal/constant/arc'
import type {
  ChainProgressRecord,
  ChainStatus,
  JournalFragmentRecord,
  WorldJournalEntryRecord,
} from '#core/journal/type'
import {
  Kysely,
  Selectable,
} from 'kysely'

const toFragment = (row: Selectable<DB['journal_fragment']>): JournalFragmentRecord => ({
  player_id: row.player_id,
  fragment_id: row.fragment_id,
  arc: row.arc,
  title: row.title,
  rendered_text: row.rendered_text,
  site_event_id: row.site_event_id,
  acquired_at: fromTimestampRequired(row.acquired_at),
  read_at: fromTimestamp(row.read_at),
})

export class PostgresJournalRepository implements JournalRepository {
  private get db(): Kysely<DB> {
    return getDatabase()
  }

  async listFragments({ player_id }: { player_id: string }): Promise<JournalFragmentRecord[]> {
    const rows = await this.db
      .selectFrom('journal_fragment')
      .selectAll()
      .where('player_id', '=', player_id)
      .orderBy('acquired_at', 'asc')
      .execute()
    return rows.map(toFragment)
  }

  async getFragment({
    player_id,
    fragment_id,
  }: { player_id: string, fragment_id: string }): Promise<JournalFragmentRecord | null> {
    const row = await this.db
      .selectFrom('journal_fragment')
      .selectAll()
      .where('player_id', '=', player_id)
      .where('fragment_id', '=', fragment_id)
      .executeTakeFirst()
    return row ? toFragment(row) : null
  }

  async addFragment(record: JournalFragmentRecord): Promise<boolean> {
    const rows = await this.db
      .insertInto('journal_fragment')
      .values({
        player_id: record.player_id,
        fragment_id: record.fragment_id,
        arc: record.arc,
        title: record.title,
        rendered_text: record.rendered_text,
        site_event_id: record.site_event_id,
        acquired_at: toTimestampRequired(record.acquired_at),
        read_at: toTimestamp(record.read_at),
      })
      .onConflict(oc => oc.columns([
        'player_id',
        'fragment_id',
      ]).doNothing())
      .returning('fragment_id')
      .execute()
    return rows.length > 0
  }

  async markRead({
    player_id,
    fragment_id,
    at,
  }: { player_id: string, fragment_id: string, at: number }): Promise<void> {
    await this.db
      .updateTable('journal_fragment')
      .set({ read_at: new Date(at) })
      .where('player_id', '=', player_id)
      .where('fragment_id', '=', fragment_id)
      .where('read_at', 'is', null)
      .execute()
  }

  async listChainProgress({ player_id }: { player_id: string }): Promise<ChainProgressRecord[]> {
    const rows = await this.db.selectFrom('chain_progress').selectAll().where('player_id', '=', player_id).execute()
    return rows.map(row => ({
      player_id: row.player_id,
      chain_id: row.chain_id as ChainId,
      step: row.step,
      status: row.status as ChainStatus,
      started_at: fromTimestampRequired(row.started_at),
      completed_at: fromTimestamp(row.completed_at),
    }))
  }

  async saveChainProgress(record: ChainProgressRecord): Promise<void> {
    await this.db
      .insertInto('chain_progress')
      .values({
        player_id: record.player_id,
        chain_id: record.chain_id,
        step: record.step,
        status: record.status,
        started_at: toTimestampRequired(record.started_at),
        completed_at: toTimestamp(record.completed_at),
      })
      .onConflict(oc => oc.columns([
        'player_id',
        'chain_id',
      ]).doUpdateSet({
        step: record.step,
        status: record.status,
        completed_at: toTimestamp(record.completed_at),
      }))
      .execute()
  }

  async listWorldEntries(): Promise<WorldJournalEntryRecord[]> {
    const rows = await this.db.selectFrom('world_journal_entry').selectAll().orderBy('unlocked_at', 'asc').execute()
    return rows.map(row => ({
      entry_code: row.entry_code,
      world_event_id: row.world_event_id,
      unlocked_at: fromTimestampRequired(row.unlocked_at),
    }))
  }

  async unlockWorldEntry(record: WorldJournalEntryRecord): Promise<void> {
    await this.db
      .insertInto('world_journal_entry')
      .values({
        entry_code: record.entry_code,
        world_event_id: record.world_event_id,
        unlocked_at: toTimestampRequired(record.unlocked_at),
      })
      .onConflict(oc => oc.column('entry_code').doNothing())
      .execute()
  }
}
