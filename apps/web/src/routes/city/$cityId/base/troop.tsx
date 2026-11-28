import React from 'react'
import { createFileRoute, redirect } from '@tanstack/react-router'
import { TroopCode } from '@eoneom/api-client'

import { TroopPage } from '#troop/page'
import { pickSearchValue } from '#helpers/search'
import { detailIdOf, formatDetail, useDetail } from '#ui/shell/detail'

type TroopSearch = {
  /** Older `?code=` links (slice 043): redirected to `detail=troop:<code>` (slice 057). */
  code?: TroopCode
}

const TroopRoute: React.FC = () => {
  const { cityId } = Route.useParams()
  const { detail } = Route.useSearch()
  const { open } = useDetail()
  return (
    <TroopPage
      cityId={cityId}
      selectedCode={pickSearchValue(Object.values(TroopCode), detailIdOf(detail, 'troop')) ?? null}
      onSelect={next => open('troop', next)}
    />
  )
}

export const Route = createFileRoute('/city/$cityId/base/troop')({
  validateSearch: (search: Record<string, unknown>): TroopSearch => ({
    code: pickSearchValue(Object.values(TroopCode), search.code),
  }),
  beforeLoad: ({ params, search }) => {
    if (search.code) {
      throw redirect({ to: '/city/$cityId/base/troop', params, search: { detail: formatDetail('troop', search.code) }, replace: true })
    }
  },
  component: TroopRoute,
})
