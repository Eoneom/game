import React from 'react'
import { createLazyFileRoute } from '@tanstack/react-router'

import { AdminWorldEventsPage } from '#admin/world-events/page'

const AdminWorldEventsRoute: React.FC = () => {
  return <AdminWorldEventsPage />
}

export const Route = createLazyFileRoute('/admin/world-events')({
  component: AdminWorldEventsRoute,
})
