/** What the bug report admin reads send (slice 063). Relative imports only: re-exported by the API client (slice 073). */
import type { FactionCode } from '../faction/constant/code'
import type {
  BugReportOutcome,
  BugReportStatus,
  BugReportStoredContext,
} from './value'

export interface AdminBugReportPlayer {
  id: string
  name: string
  faction_code: FactionCode
}

/** One row of `GET /admin/bug-reports` (slice 063 §3). */
export interface AdminBugReportListItem {
  id: string
  player: AdminBugReportPlayer | null
  created_at: number
  first_line: string
  page: string | null
  build_id: string | null
  status: BugReportStatus
  outcome: BugReportOutcome | null
}

/** `GET /admin/bug-reports`: one page of reports. */
export interface AdminBugReportsView {
  reports: AdminBugReportListItem[]
  total: number
  page: number
  page_size: number
  /** Open reports, whatever the filter: the count of the console navigation. */
  open_count: number
}

/** `GET /admin/bug-reports/:id`: the full report with its context. */
export interface AdminBugReportDetail {
  id: string
  player: AdminBugReportPlayer | null
  description: string
  context: BugReportStoredContext
  status: BugReportStatus
  outcome: BugReportOutcome | null
  note: string | null
  closed_by: { id: string, name: string } | null
  closed_at: number | null
  created_at: number
}
