import { createFileRoute, redirect } from '@tanstack/react-router'

import { formatDetail } from '#ui/shell/detail'

/** The inbox read filter in the URL (slice 075): absent means « Tous », unread first. */
export type InboxReportFilter = 'unread' | 'read'

type InboxReportSearch = {
  /** Older links (map, relics, expeditions, events): redirected to `detail=report:<id>` (slice 057). */
  report_id?: string
  filter?: InboxReportFilter
}

export const Route = createFileRoute('/inbox/report')({
  validateSearch: (search: Record<string, unknown>): InboxReportSearch => ({
    report_id: typeof search.report_id === 'string' ? search.report_id : undefined,
    filter: search.filter === 'unread' || search.filter === 'read' ? search.filter : undefined,
  }),
  beforeLoad: ({ search }) => {
    if (search.report_id) {
      throw redirect({
        to: '/inbox/report',
        search: { detail: formatDetail('report', search.report_id), ...(search.filter ? { filter: search.filter } : {}) },
        replace: true,
      })
    }
  },
})
