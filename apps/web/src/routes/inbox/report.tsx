import React from 'react'
import { createFileRoute, redirect } from '@tanstack/react-router'

import { ReportPage } from '#communication/page'
import { detailIdOf, formatDetail, useDetail } from '#ui/shell/detail'

type InboxReportSearch = {
  /** Older links (map, relics, expeditions, events): redirected to `detail=report:<id>` (slice 057). */
  report_id?: string
}

const InboxReportRoute: React.FC = () => {
  const { detail } = Route.useSearch()
  const { open } = useDetail()

  return (
    <ReportPage
      selectedReportId={detailIdOf(detail, 'report')}
      onReportSelect={(id) => open('report', id)}
    />
  )
}

export const Route = createFileRoute('/inbox/report')({
  validateSearch: (search: Record<string, unknown>): InboxReportSearch => ({
    report_id: typeof search.report_id === 'string' ? search.report_id : undefined,
  }),
  beforeLoad: ({ search }) => {
    if (search.report_id) {
      throw redirect({ to: '/inbox/report', search: { detail: formatDetail('report', search.report_id) }, replace: true })
    }
  },
  component: InboxReportRoute,
})
