import React from 'react'
import { createFileRoute } from '@tanstack/react-router'

import { AdminObjectivesPage } from '#admin/objectives/page'

const AdminObjectivesRoute: React.FC = () => {
  return <AdminObjectivesPage />
}

export const Route = createFileRoute('/admin/objectives')({
  component: AdminObjectivesRoute,
})
