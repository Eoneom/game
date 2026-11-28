import React from 'react'
import { createFileRoute, redirect } from '@tanstack/react-router'
import { TroopCode } from '@eoneom/api-client'

import { OutpostTroopPage } from '#troop/page'
import { pickSearchValue } from '#helpers/search'
import { detailIdOf, formatDetail, useDetail } from '#ui/shell/detail'

type OutpostTroopSearch = {
  /** Older `?code=` links (slice 043): redirected to `detail=troop:<code>` (slice 057). */
  code?: TroopCode
}

const OutpostTroopRoute: React.FC = () => {
  const { outpostId } = Route.useParams()
  const { detail } = Route.useSearch()
  const { open } = useDetail()
  return (
    <OutpostTroopPage
      outpostId={outpostId}
      selectedCode={pickSearchValue(Object.values(TroopCode), detailIdOf(detail, 'troop')) ?? null}
      onSelect={next => open('troop', next)}
    />
  )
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
  component: OutpostTroopRoute,
})
