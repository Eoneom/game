import React from 'react'
import { createFileRoute, redirect } from '@tanstack/react-router'
import { DefenseCode } from '@eoneom/api-client'

import { DefensePage } from '#defense/page'
import { DefenseSelection } from '#defense/list'
import { pickSearchValue } from '#helpers/search'
import { detailIdOf, formatDetail, useDetail } from '#ui/shell/detail'

type DefenseSearch = {
  /** Older `?code=` links (slice 043): redirected to `detail=defense:<code>` (slice 057). */
  code?: DefenseSelection
}

const defense_selections: DefenseSelection[] = [ 'city_wall', ...Object.values(DefenseCode) ]

const DefenseRoute: React.FC = () => {
  const { cityId } = Route.useParams()
  const { detail } = Route.useSearch()
  const { open } = useDetail()
  return (
    <DefensePage
      cityId={cityId}
      selectedCode={pickSearchValue(defense_selections, detailIdOf(detail, 'defense')) ?? null}
      onSelect={next => open('defense', next)}
    />
  )
}

export const Route = createFileRoute('/city/$cityId/base/defense')({
  validateSearch: (search: Record<string, unknown>): DefenseSearch => ({
    code: pickSearchValue(defense_selections, search.code),
  }),
  beforeLoad: ({ params, search }) => {
    if (search.code) {
      throw redirect({ to: '/city/$cityId/base/defense', params, search: { detail: formatDetail('defense', search.code) }, replace: true })
    }
  },
  component: DefenseRoute,
})
