import { createFileRoute } from '@tanstack/react-router'

/** The bare world of an outpost (slice 057): the shell draws the map, no panel opens over it. */
export const Route = createFileRoute('/outpost/$outpostId/world/map')({
  component: () => null,
})
