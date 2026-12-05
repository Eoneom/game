import React from 'react'
import { createLazyFileRoute, Outlet, useChildMatches } from '@tanstack/react-router'

import { MovementPage } from '#movement/page'

const OutpostMovementRoute: React.FC = () => {
  const { outpostId } = Route.useParams()
  const search = Route.useSearch()
  // `$movementId` and `send` render their own page.
  if (useChildMatches().length > 0) {
    return <Outlet />
  }
  return <MovementPage outpostId={outpostId} search={search} />
}

export const Route = createLazyFileRoute('/outpost/$outpostId/world/movement')({
  component: OutpostMovementRoute,
})
