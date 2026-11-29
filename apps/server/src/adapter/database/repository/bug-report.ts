import { Selectable } from 'kysely'
import { BugReportRepository } from '#app/port/repository/bug-report'
import { BugReportEntity } from '#core/bug-report/entity'
import { BugReportError } from '#core/bug-report/error'
import {
  BugReportOutcome,
  BugReportStatus,
  BugReportStoredContext
} from '#core/bug-report/value'
import { getDatabase } from '#adapter/database/context'
import type { DB } from '#adapter/database/types'
import {
  fromTimestamp,
  fromTimestampRequired,
  toTimestamp,
  toTimestampRequired
} from '#adapter/database/repository/shared/time'
import { isId } from '#shared/identification'

const buildFromRow = (row: Selectable<DB['bug_report']>): BugReportEntity => BugReportEntity.create({
  id: row.id,
  player_id: row.player_id,
  description: row.description,
  context: (row.context ?? {}) as BugReportStoredContext,
  status: row.status as BugReportStatus,
  outcome: row.outcome as BugReportOutcome | null,
  note: row.note,
  closed_by: row.closed_by,
  closed_at: fromTimestamp(row.closed_at),
  created_at: fromTimestampRequired(row.created_at),
})

/** Bug reports (slice 063). */
export class PostgresBugReportRepository implements BugReportRepository {
  async create(report: BugReportEntity): Promise<void> {
    await getDatabase()
      .insertInto('bug_report')
      .values({
        id: report.id,
        player_id: report.player_id,
        description: report.description,
        context: JSON.stringify(report.context),
        status: report.status,
        outcome: report.outcome,
        note: report.note,
        closed_by: report.closed_by,
        closed_at: toTimestamp(report.closed_at),
        created_at: toTimestampRequired(report.created_at),
      })
      .execute()
  }

  async get(id: string): Promise<BugReportEntity> {
    if (!isId(id)) {
      throw new Error(BugReportError.NOT_FOUND)
    }
    const row = await getDatabase()
      .selectFrom('bug_report')
      .selectAll()
      .where('id', '=', id)
      .executeTakeFirst()
    if (!row) {
      throw new Error(BugReportError.NOT_FOUND)
    }
    return buildFromRow(row)
  }

  async updateStatus(report: BugReportEntity): Promise<void> {
    await getDatabase()
      .updateTable('bug_report')
      .set({
        status: report.status,
        outcome: report.outcome,
        note: report.note,
        closed_by: report.closed_by,
        closed_at: toTimestamp(report.closed_at),
      })
      .where('id', '=', report.id)
      .execute()
  }

  async list({
    status,
    limit,
    offset
  }: {
    status: BugReportStatus | null
    limit: number
    offset: number
  }): Promise<{ reports: BugReportEntity[], total: number }> {
    const db = getDatabase()
    let rows_query = db.selectFrom('bug_report').selectAll()
    let count_query = db.selectFrom('bug_report').select(({ fn }) => fn.countAll<number>().as('count'))
    if (status) {
      rows_query = rows_query.where('status', '=', status)
      count_query = count_query.where('status', '=', status)
    } else {
      // `open` sorts after `closed` alphabetically: descending puts open reports first.
      rows_query = rows_query.orderBy('status', 'desc')
    }
    const [
      rows,
      total
    ] = await Promise.all([
      rows_query
        .orderBy('created_at', 'desc')
        .orderBy('id', 'desc')
        .limit(limit)
        .offset(offset)
        .execute(),
      count_query.executeTakeFirstOrThrow(),
    ])
    return {
      reports: rows.map(buildFromRow),
      total: Number(total.count),
    }
  }

  async countOpen(): Promise<number> {
    const result = await getDatabase()
      .selectFrom('bug_report')
      .select(({ fn }) => fn.countAll<number>().as('count'))
      .where('status', '=', 'open')
      .executeTakeFirstOrThrow()
    return Number(result.count)
  }
}
