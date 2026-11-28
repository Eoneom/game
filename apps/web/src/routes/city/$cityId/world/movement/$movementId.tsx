import { createFileRoute, redirect } from '@tanstack/react-router'

import { formatDetail } from '#ui/shell/detail'

/** Older movement links (slice 045): the list with the movement in the detail panel (slice 057). */
export const Route = createFileRoute('/city/$cityId/world/movement/$movementId')({
  beforeLoad: ({ params, search }) => {
    throw redirect({
      to: '/city/$cityId/world/movement',
      params: { cityId: params.cityId },
      search: { ...search, detail: formatDetail('movement', params.movementId) },
      replace: true,
    })
  },
})
