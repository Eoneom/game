import React from 'react'
import { createFileRoute } from '@tanstack/react-router'

import { AdminRelicsPage } from '#admin/relics/page'

const AdminRelicsRoute: React.FC = () => {
  return <AdminRelicsPage />
}

export const Route = createFileRoute('/admin/relics')({
  component: AdminRelicsRoute,
})
