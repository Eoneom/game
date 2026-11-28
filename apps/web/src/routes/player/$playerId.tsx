import React from 'react'
import { createFileRoute } from '@tanstack/react-router'

import { PlayerProfilePage } from '#player/profile/page'

const PlayerProfileRoute: React.FC = () => {
  const { playerId } = Route.useParams()
  return <PlayerProfilePage playerId={playerId} />
}

export const Route = createFileRoute('/player/$playerId')({
  component: PlayerProfileRoute,
})
