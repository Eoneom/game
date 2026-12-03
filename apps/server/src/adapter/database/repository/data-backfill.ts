import { getDatabase } from '#adapter/database/context'
import type { DB } from '#adapter/database/types'
import {
  fromTimestamp,
  fromTimestampRequired,
  toTimestampRequired
} from '#adapter/database/repository/shared/time'
import {
  DataBackfillRepository,
  DataBackfillState
} from '#app/port/repository/data-backfill'
import {
  Kysely,
  Selectable
} from 'kysely'

const toState = (row: Selectable<DB['data_backfill']>): DataBackfillState => ({
  key: row.key,
  cutoff_at: fromTimestampRequired(row.cutoff_at),
  cursor: row.cursor,
  done_at: fromTimestamp(row.done_at),
})

export class PostgresDataBackfillRepository implements DataBackfillRepository {
  private get db(): Kysely<DB> {
    return getDatabase()
  }

  async get({ key }: { key: string }): Promise<DataBackfillState | null> {
    const row = await this.db
      .selectFrom('data_backfill')
      .selectAll()
      .where('key', '=', key)
      .executeTakeFirst()
    return row ? toState(row) : null
  }

  async getForUpdate({ key }: { key: string }): Promise<DataBackfillState | null> {
    const row = await this.db
      .selectFrom('data_backfill')
      .selectAll()
      .where('key', '=', key)
      .forUpdate()
      .executeTakeFirst()
    return row ? toState(row) : null
  }

  async saveCursor({
    key,
    cursor,
  }: {
    key: string
    cursor: string
  }): Promise<void> {
    await this.db
      .updateTable('data_backfill')
      .set({ cursor })
      .where('key', '=', key)
      .execute()
  }

  async markDone({
    key,
    at,
  }: {
    key: string
    at: number
  }): Promise<void> {
    await this.db
      .insertInto('data_backfill')
      .values({
        key,
        cutoff_at: toTimestampRequired(at),
        cursor: null,
        done_at: toTimestampRequired(at),
      })
      .onConflict(oc => oc.column('key').doUpdateSet({ done_at: toTimestampRequired(at) }))
      .execute()
  }

  async finish({
    key,
    done_at,
  }: {
    key: string
    done_at: number
  }): Promise<void> {
    await this.db
      .updateTable('data_backfill')
      .set({ done_at: toTimestampRequired(done_at) })
      .where('key', '=', key)
      .execute()
  }
}
