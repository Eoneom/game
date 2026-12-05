import React from 'react'
import { createLazyFileRoute } from '@tanstack/react-router'

import { SystemPlayerObservabilityPage } from '#admin/system-player-observability/page'

const AdminDashboardRoute: React.FC = () => {
  return <SystemPlayerObservabilityPage />
}

export const Route = createLazyFileRoute('/admin/')({
  component: AdminDashboardRoute,
})
