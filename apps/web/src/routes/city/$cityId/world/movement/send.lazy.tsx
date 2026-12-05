import React from 'react'
import { createLazyFileRoute } from '@tanstack/react-router'

import { MovementSendRoute } from '#movement/send/route'

const CityMovementSendRoute: React.FC = () => {
  const { cityId } = Route.useParams()
  return <MovementSendRoute origin={{ kind: 'city', id: cityId }} search={Route.useSearch()} />
}

export const Route = createLazyFileRoute('/city/$cityId/world/movement/send')({
  component: CityMovementSendRoute,
})
