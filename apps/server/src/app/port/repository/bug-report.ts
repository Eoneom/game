import { BugReportEntity } from '#core/bug-report/entity'
import { BugReportStatus } from '#core/bug-report/value'

export type BugReportRepository = {
  create(report: BugReportEntity): Promise<void>
  /** Throws `bug-report:not-found` for an unknown or malformed id. */
  get(id: string): Promise<BugReportEntity>
  /** Writes status, outcome, note, closed_by and closed_at. */
  updateStatus(report: BugReportEntity): Promise<void>
  /** Newest first; without status, open reports come before closed ones. */
  list(query: {
    status: BugReportStatus | null
    limit: number
    offset: number
  }): Promise<{ reports: BugReportEntity[], total: number }>
  countOpen(): Promise<number>
}
