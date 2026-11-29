import React from 'react'
import { createFileRoute } from '@tanstack/react-router'

import { JournalPage } from '#journal/page'

type JournalSearch = { arc?: string, fragment?: string, tab?: 'relics', carnet?: true }

const JournalRoute: React.FC = () => {
  const search = Route.useSearch()
  const navigate = Route.useNavigate()
  return (
    <JournalPage
      arcId={search.arc}
      fragmentId={search.fragment}
      tab={search.tab === 'relics' ? 'relics' : 'arcs'}
      carnet={search.carnet === true}
      onSelect={next => navigate({ search: next, replace: true })}
    />
  )
}

/**
 * The Journal (slice 049): `?arc=` selects an arc, `?fragment=` opens the reader, `?tab=relics` the relics (slice 050),
 * `?carnet=1` the opening page « Le carnet » (slice 059).
 */
export const Route = createFileRoute('/journal')({
  validateSearch: (search: Record<string, unknown>): JournalSearch => ({
    arc: typeof search.arc === 'string' && search.arc ? search.arc : undefined,
    fragment: typeof search.fragment === 'string' && search.fragment ? search.fragment : undefined,
    tab: search.tab === 'relics' ? 'relics' : undefined,
    carnet: search.carnet === true || search.carnet === 1 || search.carnet === '1' || search.carnet === 'true' ? true : undefined,
  }),
  component: JournalRoute,
})
