import { createFileRoute, redirect } from '@tanstack/react-router'
import { TechnologyCode } from '@eoneom/api-client'

import { pickSearchValue } from '#helpers/search'
import { formatDetail } from '#ui/shell/detail'

type TechnologySearch = {
  /** Older `?code=` links (slice 043): redirected to `detail=technology:<code>` (slice 057). */
  code?: TechnologyCode
}

export const Route = createFileRoute('/city/$cityId/base/technology')({
  validateSearch: (search: Record<string, unknown>): TechnologySearch => ({
    code: pickSearchValue(Object.values(TechnologyCode), search.code),
  }),
  beforeLoad: ({ params, search }) => {
    if (search.code) {
      throw redirect({ to: '/city/$cityId/base/technology', params, search: { detail: formatDetail('technology', search.code) }, replace: true })
    }
  },
})
