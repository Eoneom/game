import React from 'react'
import { createLazyFileRoute } from '@tanstack/react-router'

import { OutpostRoot } from '#outpost/root'

const OutpostRoute: React.FC = () => {
  const { outpostId } = Route.useParams()
  return <OutpostRoot outpostId={outpostId} />
}

export const Route = createLazyFileRoute('/outpost/$outpostId')({
  component: OutpostRoute,
})
