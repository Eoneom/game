import React from 'react'
import { createLazyFileRoute } from '@tanstack/react-router'

import { AdminWorldPage } from '#admin/world/page'

const AdminWorldRoute: React.FC = () => {
  return <AdminWorldPage />
}

export const Route = createLazyFileRoute('/admin/world')({
  component: AdminWorldRoute,
})
