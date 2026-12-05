import React from 'react'
import { createLazyFileRoute } from '@tanstack/react-router'

import { JournalPage } from '#journal/page'

const JournalRoute: React.FC = () => {
  const search = Route.useSearch()
  const navigate = Route.useNavigate()
  // `void`: the router reports a failed navigation itself (error component); nothing waits for it.
  return (
    <JournalPage
      arcId={search.arc}
      fragmentId={search.fragment}
      tab={search.tab === 'relics' ? 'relics' : 'arcs'}
      carnet={search.carnet === true}
      onSelect={next => { void navigate({ search: next, replace: true }) }}
    />
  )
}

export const Route = createLazyFileRoute('/journal')({
  component: JournalRoute,
})
