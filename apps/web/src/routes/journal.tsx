import React from 'react'
import { createFileRoute } from '@tanstack/react-router'

import { JournalPage } from '#journal/page'

type JournalSearch = { arc?: string, fragment?: string }

const JournalRoute: React.FC = () => {
  const search = Route.useSearch()
  const navigate = Route.useNavigate()
  return (
    <JournalPage
      arcId={search.arc}
      fragmentId={search.fragment}
      onSelect={next => navigate({ search: next, replace: true })}
    />
  )
}

/** The Journal (slice 049): `?arc=` selects an arc, `?fragment=` opens the reader. */
export const Route = createFileRoute('/journal')({
  validateSearch: (search: Record<string, unknown>): JournalSearch => ({
    arc: typeof search.arc === 'string' && search.arc ? search.arc : undefined,
    fragment: typeof search.fragment === 'string' && search.fragment ? search.fragment : undefined,
  }),
  component: JournalRoute,
})
