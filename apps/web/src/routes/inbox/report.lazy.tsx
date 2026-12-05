import React from 'react'
import { createLazyFileRoute } from '@tanstack/react-router'

import { ReportPage } from '#communication/page'
import { detailIdOf, useDetail } from '#ui/shell/detail'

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

export const Route = createLazyFileRoute('/inbox/report')({
  component: InboxReportRoute,
})
