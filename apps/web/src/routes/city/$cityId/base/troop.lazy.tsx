import React from 'react'
import { createLazyFileRoute } from '@tanstack/react-router'
import { TroopCode } from '@eoneom/api-client'

import { TroopPage } from '#troop/page'
import { pickSearchValue } from '#helpers/search'
import { detailIdOf, useDetail } from '#ui/shell/detail'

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

export const Route = createLazyFileRoute('/city/$cityId/base/troop')({
  component: TroopRoute,
})
