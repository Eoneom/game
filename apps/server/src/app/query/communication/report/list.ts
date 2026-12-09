import { GenericQuery } from '#query/generic'
import type { ReportListEntry } from '#app/port/repository/report'
import {
  battleOutcome,
  ReportOutcome,
  spyOutcome,
} from '#core/communication/report/outcome'
import type { ReportListItemView } from '#core/communication/report/view'
import { ReportType } from '#core/communication/value/report-type'

export const COMMUNICATION_LIST_REPORT_PAGE_SIZE = 10

interface CommunicationListReportQueryRequest {
  player_id: string
  page: number
  was_read?: boolean
}

export interface CommunicationListReportQueryResponse {
  reports: ReportListItemView[]
  total: number
}

const normalizePage = (page: number): number => {
  return typeof page === 'number' && Number.isFinite(page) && page >= 1 ? Math.floor(page) : 1
}

/** Slice 075: battle rows by side and winner, `spy` rows by result; every other row (`spy_detected` included) has none. */
const outcomeOf = ({
  report,
  battle,
  spy,
}: ReportListEntry): ReportOutcome | null => {
  if (report.type === ReportType.BATTLE && battle) {
    return battleOutcome(battle)
  }
  if (report.type === ReportType.SPY && spy) {
    return spyOutcome(spy)
  }
  return null
}

export class CommunicationListReportQuery extends GenericQuery<CommunicationListReportQueryRequest, CommunicationListReportQueryResponse> {
  constructor() {
    super({ name: 'communication:report:list' })
  }

  protected async get({
    player_id,
    page,
    was_read
  }: CommunicationListReportQueryRequest): Promise<CommunicationListReportQueryResponse> {
    const limit = COMMUNICATION_LIST_REPORT_PAGE_SIZE
    const offset = (normalizePage(page) - 1) * limit
    const {
      reports, total
    } = await this.repository.report.list({
      player_id,
      limit,
      offset,
      ...(was_read !== undefined ? { was_read } : {})
    })
    return {
      reports: reports.map(entry => ({
        id: entry.report.id,
        type: entry.report.type,
        recorded_at: entry.report.recorded_at,
        was_read: entry.report.was_read,
        origin: entry.report.origin,
        destination: entry.report.destination,
        outcome: outcomeOf(entry),
      })),
      total
    }
  }
}
