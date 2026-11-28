import React from 'react'
import { createFileRoute } from '@tanstack/react-router'

import { AdminWorldPage } from '#admin/world/page'

const AdminWorldRoute: React.FC = () => {
  return <AdminWorldPage />
}

export const Route = createFileRoute('/admin/world')({
  component: AdminWorldRoute,
})
