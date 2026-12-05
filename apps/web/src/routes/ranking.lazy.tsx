import React from 'react'
import { createLazyFileRoute } from '@tanstack/react-router'

import { RankingPage } from '#ranking/page'

const RankingRoute: React.FC = () => {
  const search = Route.useSearch()
  const navigate = Route.useNavigate()

  // `void`: the router reports a failed navigation itself (error component); nothing waits for it.
  return <RankingPage search={search} onNavigate={(next) => { void navigate({ search: next }) }} />
}

export const Route = createLazyFileRoute('/ranking')({
  component: RankingRoute,
})
