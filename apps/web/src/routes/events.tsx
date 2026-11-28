import { createFileRoute } from '@tanstack/react-router'

import { WorldEventsPage } from '#world-event/page'

/** World events (slice 053): current and upcoming events, the horde detail, « Chroniques ». */
export const Route = createFileRoute('/events')({
  component: WorldEventsPage,
})
