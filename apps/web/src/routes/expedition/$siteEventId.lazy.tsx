import React from 'react'
import { createLazyFileRoute, useRouter } from '@tanstack/react-router'

import { ExpeditionDialog } from '#expedition/dialog'

const ExpeditionRoute: React.FC = () => {
  const { siteEventId } = Route.useParams()
  const router = useRouter()
  return <ExpeditionDialog siteEventId={siteEventId} onClose={() => router.history.back()} />
}

/** Expedition dialog (slice 049), reachable from toasts, the map drawer, the movements page and reports. */
export const Route = createLazyFileRoute('/expedition/$siteEventId')({
  component: ExpeditionRoute,
})
