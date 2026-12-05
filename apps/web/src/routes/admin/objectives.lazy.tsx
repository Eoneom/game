import React from 'react'
import { createLazyFileRoute } from '@tanstack/react-router'

import { AdminObjectivesPage } from '#admin/objectives/page'

const AdminObjectivesRoute: React.FC = () => {
  return <AdminObjectivesPage />
}

export const Route = createLazyFileRoute('/admin/objectives')({
  component: AdminObjectivesRoute,
})
