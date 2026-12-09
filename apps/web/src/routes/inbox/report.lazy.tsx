import React from 'react'
import { createLazyFileRoute, useNavigate } from '@tanstack/react-router'

import { ReportPage } from '#communication/page'
import { detailIdOf, useDetail } from '#ui/shell/detail'
import type { InboxReportFilter } from './report'

const InboxReportRoute: React.FC = () => {
  const { detail, filter } = Route.useSearch() as { detail?: string, filter?: InboxReportFilter }
  const { open } = useDetail()
  const navigate = useNavigate()

  return (
    <ReportPage
      selectedReportId={detailIdOf(detail, 'report')}
      onReportSelect={(id) => open('report', id)}
      filter={filter}
      // Opening a report keeps the filter (useDetail merges the search); changing it keeps the open report.
      onFilterChange={(next) => { void navigate({ to: '/inbox/report', search: (previous: Record<string, unknown>) => ({ ...previous, filter: next }) } as never) }}
    />
  )
}

export const Route = createLazyFileRoute('/inbox/report')({
  component: InboxReportRoute,
})
