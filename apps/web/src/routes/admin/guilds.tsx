import React from 'react'
import { createFileRoute } from '@tanstack/react-router'

import { AdminGuildsPage } from '#admin/guilds/page'

const AdminGuildsRoute: React.FC = () => {
  return <AdminGuildsPage />
}

export const Route = createFileRoute('/admin/guilds')({
  component: AdminGuildsRoute,
})
