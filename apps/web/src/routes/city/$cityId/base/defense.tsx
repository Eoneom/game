import { createFileRoute, redirect } from '@tanstack/react-router'
import { DefenseCode } from '@eoneom/api-client'

import type { DefenseSelection } from '#defense/list'
import { pickSearchValue } from '#helpers/search'
import { formatDetail } from '#ui/shell/detail'

type DefenseSearch = {
  /** Older `?code=` links (slice 043): redirected to `detail=defense:<code>` (slice 057). */
  code?: DefenseSelection
}

export const defense_selections: DefenseSelection[] = [ 'city_wall', ...Object.values(DefenseCode) ]

export const Route = createFileRoute('/city/$cityId/base/defense')({
  validateSearch: (search: Record<string, unknown>): DefenseSearch => ({
    code: pickSearchValue(defense_selections, search.code),
  }),
  beforeLoad: ({ params, search }) => {
    if (search.code) {
      throw redirect({ to: '/city/$cityId/base/defense', params, search: { detail: formatDetail('defense', search.code) }, replace: true })
    }
  },
})
