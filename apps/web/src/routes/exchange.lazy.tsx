import React from 'react'
import { createLazyFileRoute } from '@tanstack/react-router'

import { ExchangePage } from '#exchange/page'

const ExchangeRoute: React.FC = () => {
  const search = Route.useSearch()
  const navigate = Route.useNavigate()

  return <ExchangePage search={search} onNavigate={(next) => navigate({ search: next, replace: true })} />
}

export const Route = createLazyFileRoute('/exchange')({
  component: ExchangeRoute,
})
