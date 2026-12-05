import React from 'react'
import { createLazyFileRoute, Outlet, useChildMatches } from '@tanstack/react-router'

import { MovementPage } from '#movement/page'

const MovementRoute: React.FC = () => {
  const { cityId } = Route.useParams()
  const search = Route.useSearch()
  // `$movementId` and `send` render their own page.
  if (useChildMatches().length > 0) {
    return <Outlet />
  }
  return <MovementPage cityId={cityId} search={search} />
}

export const Route = createLazyFileRoute('/city/$cityId/world/movement')({
  component: MovementRoute,
})
