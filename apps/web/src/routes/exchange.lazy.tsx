import React from 'react'
import { createLazyFileRoute } from '@tanstack/react-router'

import { ExchangePage } from '#exchange/page'

const ExchangeRoute: React.FC = () => {
  const search = Route.useSearch()
  const navigate = Route.useNavigate()

  // `void`: the router reports a failed navigation itself (error component); nothing waits for it.
  return <ExchangePage search={search} onNavigate={(next) => { void navigate({ search: next, replace: true }) }} />
}

export const Route = createLazyFileRoute('/exchange')({
  component: ExchangeRoute,
})
