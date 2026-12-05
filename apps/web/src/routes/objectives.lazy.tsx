import React from 'react'
import { createLazyFileRoute } from '@tanstack/react-router'

import { ObjectivesPage } from '#objective/page'

const ObjectivesRoute: React.FC = () => {
  const search = Route.useSearch()
  const navigate = Route.useNavigate()

  // `void`: the router reports a failed navigation itself (error component); nothing waits for it.
  return (
    <ObjectivesPage
      tab={search.tab ?? 'guide'}
      onTabChange={tab => { void navigate({ search: { tab: tab === 'guide' ? undefined : tab }, replace: true }) }}
    />
  )
}

export const Route = createLazyFileRoute('/objectives')({
  component: ObjectivesRoute,
})
