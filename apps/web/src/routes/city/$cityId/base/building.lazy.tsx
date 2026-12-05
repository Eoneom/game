import React from 'react'
import { createLazyFileRoute } from '@tanstack/react-router'

import { BuildingPage } from '#building/page'
import { pickSearchValue } from '#helpers/search'
import { detailIdOf, useDetail } from '#ui/shell/detail'
import { listed_building_codes } from './building'

const BuildingRoute: React.FC = () => {
  const { cityId } = Route.useParams()
  const { detail } = Route.useSearch()
  const { open } = useDetail()
  return (
    <BuildingPage
      cityId={cityId}
      selectedCode={pickSearchValue(listed_building_codes, detailIdOf(detail, 'building')) ?? null}
      onSelect={next => open('building', next)}
    />
  )
}

export const Route = createLazyFileRoute('/city/$cityId/base/building')({
  component: BuildingRoute,
})
