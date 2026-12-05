import { createFileRoute } from '@tanstack/react-router'

import { validateMovementSendSearch } from '#movement/send/search'

/** Send wizard (slice 045): a static segment, matched before `$movementId`. */
export const Route = createFileRoute('/city/$cityId/world/movement/send')({
  validateSearch: validateMovementSendSearch,
})
