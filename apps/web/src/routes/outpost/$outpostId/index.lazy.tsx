import React from 'react'
import { createLazyFileRoute } from '@tanstack/react-router'

import { OutpostDashboard } from '#outpost/dashboard'

const OutpostRoute: React.FC = () => {
  const { outpostId } = Route.useParams()
  return <OutpostDashboard outpostId={outpostId} />
}

export const Route = createLazyFileRoute('/outpost/$outpostId/')({
  component: OutpostRoute,
})
