import React from 'react'
import { createLazyFileRoute } from '@tanstack/react-router'
import { TroopCode } from '@eoneom/api-client'

import { OutpostTroopPage } from '#troop/page'
import { pickSearchValue } from '#helpers/search'
import { detailIdOf, useDetail } from '#ui/shell/detail'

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

export const Route = createLazyFileRoute('/outpost/$outpostId/troop')({
  component: OutpostTroopRoute,
})
