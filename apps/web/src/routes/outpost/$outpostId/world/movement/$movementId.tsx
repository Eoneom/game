import { createFileRoute, redirect } from '@tanstack/react-router'

import { formatDetail } from '#ui/shell/detail'

/** Older movement links (slice 045): the list with the movement in the detail panel (slice 057). */
export const Route = createFileRoute('/outpost/$outpostId/world/movement/$movementId')({
  beforeLoad: ({ params, search }) => {
    throw redirect({
      to: '/outpost/$outpostId/world/movement',
      params: { outpostId: params.outpostId },
      search: { ...search, detail: formatDetail('movement', params.movementId) },
      replace: true,
    })
  },
})
