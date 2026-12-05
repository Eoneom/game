import React from 'react'
import { createLazyFileRoute } from '@tanstack/react-router'

import { AdminRouteGate } from '#admin/session'
import { AdminBugReportsPage } from '#admin/bug-reports/page'

const AdminBugReportsRoute: React.FC = () => {
  const search = Route.useSearch()
  const navigate = Route.useNavigate()
  // `void`: the router reports a failed navigation itself (error component); nothing waits for it.
  return (
    <AdminRouteGate>
      {() => <AdminBugReportsPage search={search} onNavigate={(next) => { void navigate({ search: next }) }} />}
    </AdminRouteGate>
  )
}

export const Route = createLazyFileRoute('/admin/bug-reports')({
  component: AdminBugReportsRoute,
})
