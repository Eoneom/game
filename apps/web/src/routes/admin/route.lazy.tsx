import React from 'react'
import { Outlet, createLazyFileRoute } from '@tanstack/react-router'

import { AdminShell } from '#admin/layout'

const AdminRouteLayout: React.FC = () => {
  return (
    <AdminShell>
      <Outlet />
    </AdminShell>
  )
}

export const Route = createLazyFileRoute('/admin')({
  component: AdminRouteLayout,
})
