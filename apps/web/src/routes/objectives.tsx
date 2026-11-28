import React from 'react'
import { createFileRoute } from '@tanstack/react-router'

import { ObjectivesPage } from '#objective/page'
import { isObjectiveTab, type ObjectiveTab } from '#objective/translations'

type ObjectivesSearch = { tab?: ObjectiveTab }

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

export const Route = createFileRoute('/objectives')({
  validateSearch: (search: Record<string, unknown>): ObjectivesSearch => ({
    tab: isObjectiveTab(search.tab) ? search.tab : undefined,
  }),
  component: ObjectivesRoute,
})
