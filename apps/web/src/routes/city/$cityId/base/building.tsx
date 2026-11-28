import React from 'react'
import { createFileRoute, redirect } from '@tanstack/react-router'
import { BuildingCode } from '@eoneom/api-client'

import { BuildingPage } from '#building/page'
import { isBuildingListed } from '#building/layer'
import { pickSearchValue } from '#helpers/search'
import { detailIdOf, formatDetail, useDetail } from '#ui/shell/detail'

type BuildingSearch = {
  /** Older `?code=` links (slice 043): redirected to `detail=building:<code>` (slice 057). */
  code?: BuildingCode
}

const listed_building_codes = Object.values(BuildingCode).filter(code => isBuildingListed({ code }))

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

export const Route = createFileRoute('/city/$cityId/base/building')({
  validateSearch: (search: Record<string, unknown>): BuildingSearch => ({
    code: pickSearchValue(listed_building_codes, search.code),
  }),
  beforeLoad: ({ params, search }) => {
    if (search.code) {
      throw redirect({ to: '/city/$cityId/base/building', params, search: { detail: formatDetail('building', search.code) }, replace: true })
    }
  },
  component: BuildingRoute,
})
