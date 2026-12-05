import React from 'react'
import { createLazyFileRoute } from '@tanstack/react-router'

import { ObjectivesPage } from '#objective/page'

const ObjectivesRoute: React.FC = () => {
  const search = Route.useSearch()
  const navigate = Route.useNavigate()

  return (
    <ObjectivesPage
      tab={search.tab ?? 'guide'}
      onTabChange={tab => navigate({ search: { tab: tab === 'guide' ? undefined : tab }, replace: true })}
    />
  )
}

export const Route = createLazyFileRoute('/objectives')({
  component: ObjectivesRoute,
})
