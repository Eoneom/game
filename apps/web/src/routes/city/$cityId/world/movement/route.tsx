import { createFileRoute } from '@tanstack/react-router'

import { validateMovementListSearch } from '#movement/list/sort'

export const Route = createFileRoute('/city/$cityId/world/movement')({
  validateSearch: validateMovementListSearch,
})
