import { createFileRoute } from '@tanstack/react-router'

import { validateMovementSendSearch } from '#movement/send/search'

/** Send wizard (slice 045) from an outpost: a static segment, matched before `$movementId`. */
export const Route = createFileRoute('/outpost/$outpostId/world/movement/send')({
  validateSearch: validateMovementSendSearch,
})
