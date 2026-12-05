import { createFileRoute, redirect } from '@tanstack/react-router'

import { formatDetail } from '#ui/shell/detail'

type InboxReportSearch = {
  /** Older links (map, relics, expeditions, events): redirected to `detail=report:<id>` (slice 057). */
  report_id?: string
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
})
