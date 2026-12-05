import React from 'react'
import { createLazyFileRoute } from '@tanstack/react-router'

import { AdminGuildsPage } from '#admin/guilds/page'

const AdminGuildsRoute: React.FC = () => {
  return <AdminGuildsPage />
}

export const Route = createLazyFileRoute('/admin/guilds')({
  component: AdminGuildsRoute,
})
