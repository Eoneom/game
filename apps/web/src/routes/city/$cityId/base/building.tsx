import { createFileRoute, redirect } from '@tanstack/react-router'
import { BuildingCode } from '@eoneom/api-client'

import { isBuildingListed } from '#building/layer'
import { pickSearchValue } from '#helpers/search'
import { formatDetail } from '#ui/shell/detail'

type BuildingSearch = {
  /** Older `?code=` links (slice 043): redirected to `detail=building:<code>` (slice 057). */
  code?: BuildingCode
}

export const listed_building_codes = Object.values(BuildingCode).filter(code => isBuildingListed({ code }))

export const Route = createFileRoute('/city/$cityId/base/building')({
  validateSearch: (search: Record<string, unknown>): BuildingSearch => ({
    code: pickSearchValue(listed_building_codes, search.code),
  }),
  beforeLoad: ({ params, search }) => {
    if (search.code) {
      throw redirect({ to: '/city/$cityId/base/building', params, search: { detail: formatDetail('building', search.code) }, replace: true })
    }
  },
})
