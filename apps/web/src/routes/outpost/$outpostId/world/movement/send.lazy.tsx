import React from 'react'
import { createLazyFileRoute } from '@tanstack/react-router'

import { MovementSendRoute } from '#movement/send/route'

const OutpostMovementSendRoute: React.FC = () => {
  const { outpostId } = Route.useParams()
  return <MovementSendRoute origin={{ kind: 'outpost', id: outpostId }} search={Route.useSearch()} />
}

export const Route = createLazyFileRoute('/outpost/$outpostId/world/movement/send')({
  component: OutpostMovementSendRoute,
})
