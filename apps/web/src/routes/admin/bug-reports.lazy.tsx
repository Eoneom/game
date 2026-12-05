import React from 'react'
import { createLazyFileRoute } from '@tanstack/react-router'

import { AdminRouteGate } from '#admin/session'
import { AdminBugReportsPage } from '#admin/bug-reports/page'

const AdminBugReportsRoute: React.FC = () => {
  const search = Route.useSearch()
  const navigate = Route.useNavigate()
  return (
    <AdminRouteGate>
      {() => <AdminBugReportsPage search={search} onNavigate={(next) => navigate({ search: next })} />}
    </AdminRouteGate>
  )
}

export const Route = createLazyFileRoute('/admin/bug-reports')({
  component: AdminBugReportsRoute,
})
