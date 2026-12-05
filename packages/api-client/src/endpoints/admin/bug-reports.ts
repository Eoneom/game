import type {
  BugReportOutcome,
  BugReportStatus,
} from '@server-core/bug-report/value'
import type {
  AdminBugReportDetail,
  AdminBugReportsView,
} from '@server-core/bug-report/admin-view'
import { GenericResponse } from '../../response'

export type AdminBugReportStatusFilter = BugReportStatus | 'all'

/** The bug report admin read models live in the server core (slice 073). */
export type {
  AdminBugReportDetail,
  AdminBugReportListItem,
  AdminBugReportPlayer,
} from '@server-core/bug-report/admin-view'

export type AdminBugReportsResponse = GenericResponse<AdminBugReportsView>

export type AdminBugReportResponse = GenericResponse<AdminBugReportDetail>

export interface AdminBugReportCloseRequest {
  outcome: BugReportOutcome
  note?: string
}
