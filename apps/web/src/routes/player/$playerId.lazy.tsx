import React from 'react'
import { createLazyFileRoute } from '@tanstack/react-router'

import { PlayerProfilePage } from '#player/profile/page'

const PlayerProfileRoute: React.FC = () => {
  const { playerId } = Route.useParams()
  return <PlayerProfilePage playerId={playerId} />
}

export const Route = createLazyFileRoute('/player/$playerId')({
  component: PlayerProfileRoute,
})
