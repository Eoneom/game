import React from 'react'
import { createLazyFileRoute } from '@tanstack/react-router'

import { RankingPage } from '#ranking/page'

const RankingRoute: React.FC = () => {
  const search = Route.useSearch()
  const navigate = Route.useNavigate()

  return <RankingPage search={search} onNavigate={(next) => navigate({ search: next })} />
}

export const Route = createLazyFileRoute('/ranking')({
  component: RankingRoute,
})
