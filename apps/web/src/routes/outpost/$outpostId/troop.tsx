import { createFileRoute, redirect } from '@tanstack/react-router'
import { TroopCode } from '@eoneom/api-client'

import { pickSearchValue } from '#helpers/search'
import { formatDetail } from '#ui/shell/detail'

type OutpostTroopSearch = {
  /** Older `?code=` links (slice 043): redirected to `detail=troop:<code>` (slice 057). */
  code?: TroopCode
}

export const Route = createFileRoute('/outpost/$outpostId/troop')({
  validateSearch: (search: Record<string, unknown>): OutpostTroopSearch => ({
    code: pickSearchValue(Object.values(TroopCode), search.code),
  }),
  beforeLoad: ({ params, search }) => {
    if (search.code) {
      throw redirect({ to: '/outpost/$outpostId/troop', params, search: { detail: formatDetail('troop', search.code) }, replace: true })
    }
  },
})
