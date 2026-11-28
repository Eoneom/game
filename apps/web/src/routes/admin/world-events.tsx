import React from 'react'
import { createFileRoute } from '@tanstack/react-router'

import { AdminWorldEventsPage } from '#admin/world-events/page'

const AdminWorldEventsRoute: React.FC = () => {
  return <AdminWorldEventsPage />
}

export const Route = createFileRoute('/admin/world-events')({
  component: AdminWorldEventsRoute,
})
