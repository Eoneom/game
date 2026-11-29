import {
  NextFunction, Request, Response
} from 'express'
import type {
  AdminBugReportResponse,
  AdminBugReportsResponse,
} from '@eoneom/api-client/src/endpoints/admin/bug-reports'
import { closeBugReport } from '#app/command/bug-report/close'
import { reopenBugReport } from '#app/command/bug-report/reopen'
import {
  getAdminBugReport,
  listAdminBugReports
} from '#app/query/bug-report/admin'
import { BugReportError } from '#core/bug-report/error'
import { BugReportStatus } from '#core/bug-report/value'
import { getPlayerIdFromContext } from '#web/helpers'
import { isId } from '#shared/identification'

const reportId = (req: Request): string => {
  const value = String(req.params.report_id ?? '')
  if (!isId(value)) {
    throw new Error(BugReportError.NOT_FOUND)
  }
  return value
}

/** `open` (default) and `closed` filter; `all` or anything else lists every report. */
const statusFilter = (value: unknown): BugReportStatus | null => {
  if (value === undefined || value === 'open') {
    return 'open'
  }
  return value === 'closed' ? 'closed' : null
}

const pageNumber = (value: unknown): number => {
  const page = Number.parseInt(String(value ?? '1'), 10)
  return Number.isFinite(page) && page >= 1 ? page : 1
}

/** `GET /admin/bug-reports?status=open|closed|all&page=` (slice 063). */
export const adminBugReportsListHandler = async (req: Request, res: Response<AdminBugReportsResponse>, next: NextFunction) => {
  try {
    return res.json({
      status: 'ok',
      data: await listAdminBugReports({
        status: statusFilter(req.query.status),
        page: pageNumber(req.query.page),
      }),
    })
  } catch (err) {
    next(err)
  }
}

/** `GET /admin/bug-reports/:report_id`. */
export const adminBugReportGetHandler = async (req: Request, res: Response<AdminBugReportResponse>, next: NextFunction) => {
  try {
    return res.json({
      status: 'ok',
      data: await getAdminBugReport({ report_id: reportId(req) }),
    })
  } catch (err) {
    next(err)
  }
}

/** `POST /admin/bug-reports/:report_id/close` `{ outcome, note? }`: closes and sends the letter. */
export const adminBugReportCloseHandler = async (req: Request, res: Response<AdminBugReportResponse>, next: NextFunction) => {
  try {
    const report_id = reportId(req)
    const body = (req.body ?? {}) as { outcome?: unknown, note?: unknown }
    await closeBugReport({
      report_id,
      admin_id: getPlayerIdFromContext(res),
      outcome: body.outcome,
      note: body.note,
    })
    return res.json({
      status: 'ok',
      data: await getAdminBugReport({ report_id }),
    })
  } catch (err) {
    next(err)
  }
}

/** `POST /admin/bug-reports/:report_id/reopen`: back to `open`, no letter. */
export const adminBugReportReopenHandler = async (req: Request, res: Response<AdminBugReportResponse>, next: NextFunction) => {
  try {
    const report_id = reportId(req)
    await reopenBugReport({ report_id })
    return res.json({
      status: 'ok',
      data: await getAdminBugReport({ report_id }),
    })
  } catch (err) {
    next(err)
  }
}
