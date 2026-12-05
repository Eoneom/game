import React from 'react'
import { createLazyFileRoute } from '@tanstack/react-router'

import { AdminRelicsPage } from '#admin/relics/page'

const AdminRelicsRoute: React.FC = () => {
  return <AdminRelicsPage />
}

export const Route = createLazyFileRoute('/admin/relics')({
  component: AdminRelicsRoute,
})
