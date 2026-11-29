import { Factory } from '#adapter/factory'
import { BUG_REPORT_ADMIN_PAGE_SIZE } from '#core/bug-report/constant'
import { BugReportEntity } from '#core/bug-report/entity'
import { BugReportService } from '#core/bug-report/service'
import { BugReportStatus } from '#core/bug-report/value'
import { PlayerEntity } from '#core/player/entity'
import type {
  AdminBugReportDetail,
  AdminBugReportListItem,
  AdminBugReportPlayer,
  AdminBugReportsResponse,
} from '@eoneom/api-client/src/endpoints/admin/bug-reports'

type AdminBugReportsData = Extract<AdminBugReportsResponse, { status: 'ok' }>['data']

const playerView = (players: Map<string, PlayerEntity>, player_id: string): AdminBugReportPlayer | null => {
  const player = players.get(player_id)
  return player ? {
    id: player.id,
    name: player.name,
    faction_code: player.faction_code,
  } : null
}

const playersById = async (ids: (string | null)[]): Promise<Map<string, PlayerEntity>> => {
  const unique = [ ...new Set(ids.filter((value): value is string => value !== null)) ]
  if (unique.length === 0) {
    return new Map()
  }
  const players = await Factory.getRepository().player.listByIds(unique)
  return new Map(players.map(player => [
    player.id,
    player
  ]))
}

const listItem = (report: BugReportEntity, players: Map<string, PlayerEntity>): AdminBugReportListItem => ({
  id: report.id,
  player: playerView(players, report.player_id),
  created_at: report.created_at,
  first_line: BugReportService.firstLine(report.description),
  page: typeof report.context.page === 'string' ? report.context.page : null,
  build_id: typeof report.context.build_id === 'string' && report.context.build_id ? report.context.build_id : null,
  status: report.status,
  outcome: report.outcome,
})

/** `GET /admin/bug-reports?status=open|closed|all&page=` (slice 063 §3): newest first, open ones first for `all`. */
export async function listAdminBugReports({
  status,
  page
}: {
  status: BugReportStatus | null
  page: number
}): Promise<AdminBugReportsData> {
  const repository = Factory.getRepository()
  const [
    {
      reports, total 
    },
    open_count
  ] = await Promise.all([
    repository.bug_report.list({
      status,
      limit: BUG_REPORT_ADMIN_PAGE_SIZE,
      offset: (page - 1) * BUG_REPORT_ADMIN_PAGE_SIZE,
    }),
    repository.bug_report.countOpen(),
  ])
  const players = await playersById(reports.map(report => report.player_id))
  return {
    reports: reports.map(report => listItem(report, players)),
    total,
    page,
    page_size: BUG_REPORT_ADMIN_PAGE_SIZE,
    open_count,
  }
}

/** The full report with its context and who closed it. */
export async function buildAdminBugReportDetail(report: BugReportEntity): Promise<AdminBugReportDetail> {
  const players = await playersById([
    report.player_id,
    report.closed_by
  ])
  const closer = report.closed_by ? players.get(report.closed_by) : undefined
  return {
    id: report.id,
    player: playerView(players, report.player_id),
    description: report.description,
    context: report.context,
    status: report.status,
    outcome: report.outcome,
    note: report.note,
    closed_by: closer ? {
      id: closer.id,
      name: closer.name
    } : null,
    closed_at: report.closed_at,
    created_at: report.created_at,
  }
}

/** `GET /admin/bug-reports/:id`. */
export async function getAdminBugReport({ report_id }: { report_id: string }): Promise<AdminBugReportDetail> {
  const report = await Factory.getRepository().bug_report.get(report_id)
  return buildAdminBugReportDetail(report)
}
