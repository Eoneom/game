import type { ReportListItemView } from '@server-core/communication/report/view'
import { GenericResponse } from '../../../response'

export interface CommunicationListReportRequest {
  page?: number
  was_read?: boolean
}

export interface CommunicationListReportDataResponse {
  /** Unread first, then newest first, under every filter (slice 075). */
  reports: ReportListItemView[]
  total: number
  page_size: number
}

export type CommunicationListReportResponse = GenericResponse<CommunicationListReportDataResponse>
