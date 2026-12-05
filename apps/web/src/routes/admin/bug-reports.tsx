import { createFileRoute } from '@tanstack/react-router'

import type { AdminBugReportsSearch } from '#admin/bug-reports/page'

export const Route = createFileRoute('/admin/bug-reports')({
  validateSearch: (search: Record<string, unknown>): AdminBugReportsSearch => {
    const page = Number(search.page)
    return {
      status: search.status === 'closed' || search.status === 'all' ? search.status : undefined,
      page: Number.isInteger(page) && page > 1 ? page : undefined,
      report: typeof search.report === 'string' && search.report.length > 0 ? search.report : undefined,
    }
  },
})
