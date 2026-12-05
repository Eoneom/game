import React from 'react'
import { createLazyFileRoute } from '@tanstack/react-router'
import { TechnologyCode } from '@eoneom/api-client'

import { TechnologyPage } from '#technology/page'
import { pickSearchValue } from '#helpers/search'
import { detailIdOf, useDetail } from '#ui/shell/detail'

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

export const Route = createLazyFileRoute('/city/$cityId/base/technology')({
  component: TechnologyRoute,
})
