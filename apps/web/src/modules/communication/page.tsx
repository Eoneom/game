import { LayoutPage } from '#ui/layout/page'
import React, { useState } from 'react'
import { ReportList, type ReportReadFilter } from '#communication/report/list'
import { ReportDetails } from '#communication/report/details'
import { InboxTabs } from '#communication/inbox-tabs'
import { useLocationDirectory } from '#movement/location-label'
import {
  useListReports,
  useGetReport,
  useCountUnreadReports,
  useMarkAllReportsAsRead,
} from '#communication/report/hooks'

/** The `filter` search param (slice 075): `unread`, `read`, absent for « Tous ». */
type InboxFilter = 'unread' | 'read' | undefined

const toReadFilter = (filter: InboxFilter): ReportReadFilter => filter === undefined ? undefined : filter === 'read'

const toInboxFilter = (filter: ReportReadFilter): InboxFilter => filter === undefined ? undefined : filter ? 'read' : 'unread'

export const ReportPage: React.FC<{
  selectedReportId: string | null
  onReportSelect: (reportId: string) => void
  filter?: InboxFilter
  onFilterChange: (filter: InboxFilter) => void
}> = ({ selectedReportId, onReportSelect, filter, onFilterChange }) => {
  const [ page, setPage ] = useState({ filter, number: 1 })
  // A filter change (from the URL) resets the page to 1.
  const currentPage = page.filter === filter ? page.number : 1
  const wasReadFilter = toReadFilter(filter)

  const { data: reportsData } = useListReports(currentPage, wasReadFilter)
  const { data: report } = useGetReport(selectedReportId)
  const { data: unreadCount = 0 } = useCountUnreadReports()
  const markAllAsRead = useMarkAllReportsAsRead()
  const directory = useLocationDirectory()

  const reports = reportsData?.reports ?? []

  return <LayoutPage details={report && <ReportDetails report={report}/>} detail={{ title: 'Rapport', open: Boolean(selectedReportId) }}>
    <InboxTabs active="report" />
    <ReportList
      reports={reports}
      loading={!reportsData}
      currentPage={currentPage}
      total={reportsData?.total ?? 0}
      pageSize={reportsData?.page_size ?? 0}
      wasReadFilter={wasReadFilter}
      unreadCount={unreadCount}
      markAllPending={markAllAsRead.isPending}
      directory={directory}
      onPageChange={number => setPage({ filter, number })}
      onFilterChange={next => onFilterChange(toInboxFilter(next))}
      onReportSelect={onReportSelect}
      onMarkAllAsRead={() => markAllAsRead.mutate()}
    />
  </LayoutPage>
}
