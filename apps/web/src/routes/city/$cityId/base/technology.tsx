import React from 'react'
import { createFileRoute, redirect } from '@tanstack/react-router'
import { TechnologyCode } from '@eoneom/api-client'

import { TechnologyPage } from '#technology/page'
import { pickSearchValue } from '#helpers/search'
import { detailIdOf, formatDetail, useDetail } from '#ui/shell/detail'

type TechnologySearch = {
  /** Older `?code=` links (slice 043): redirected to `detail=technology:<code>` (slice 057). */
  code?: TechnologyCode
}

const TechnologyRoute: React.FC = () => {
  const { cityId } = Route.useParams()
  const { detail } = Route.useSearch()
  const { open } = useDetail()
  return (
    <TechnologyPage
      cityId={cityId}
      selectedCode={pickSearchValue(Object.values(TechnologyCode), detailIdOf(detail, 'technology')) ?? null}
      onSelect={next => open('technology', next)}
    />
  )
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
  component: TechnologyRoute,
})
