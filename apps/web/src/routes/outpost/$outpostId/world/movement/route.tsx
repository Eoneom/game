import { createFileRoute } from '@tanstack/react-router'

import { validateMovementListSearch } from '#movement/list/sort'

export const Route = createFileRoute('/outpost/$outpostId/world/movement')({
  validateSearch: validateMovementListSearch,
})
