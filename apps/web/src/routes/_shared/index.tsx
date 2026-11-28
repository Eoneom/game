import { createFileRoute } from '@tanstack/react-router'

/** `/` renders nothing over the world: `SharedRoot` lands on the city dashboard (slice 057). */
export const Route = createFileRoute('/_shared/')({
  component: () => null,
})
