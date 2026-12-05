import React from 'react'
import { createLazyFileRoute } from '@tanstack/react-router'

import { DefensePage } from '#defense/page'
import { pickSearchValue } from '#helpers/search'
import { detailIdOf, useDetail } from '#ui/shell/detail'
import { defense_selections } from './defense'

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

export const Route = createLazyFileRoute('/city/$cityId/base/defense')({
  component: DefenseRoute,
})
