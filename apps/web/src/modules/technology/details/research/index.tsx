import React from 'react'
import { RESEARCH_QUEUE_LIMIT, TECHNOLOGY_MAX_LEVEL } from '@eoneom/api-client'

import { hasEnoughResources } from '#city/helper'
import { Technology, TechnologyItem } from '#types'
import { Button } from '#ui/button'
import { useRequirement } from '#requirement/hook'
import { useGetCity } from '#city/hooks'
import { useListTechnologies, useResearchTechnology } from '#technology/hooks'

interface Props {
  cityId: string
  technology: Technology
}

export const TechnologyDetailsResearch: React.FC<Props> = ({ cityId, technology }) => {
  const { data: city } = useGetCity(cityId)
  const { data } = useListTechnologies({ cityId })
  const technologies = data?.technologies ?? []
  const researchQueue = data?.research_queue ?? []
  const research = useResearchTechnology(cityId)
  const { isRequirementMet } = useRequirement({ cityId, requirement: technology.requirement })

  const inProgress = technologies.find(
    (t): t is Extract<TechnologyItem, { research_at: number }> => 'research_at' in t
  )

  const canStart = !inProgress &&
    hasEnoughResources({ city: city ?? null, cost: technology.research_cost }) &&
    isRequirementMet

  const canEnqueue = Boolean(inProgress) && researchQueue.length < RESEARCH_QUEUE_LIMIT

  // Slices 056 / 076: guild technologies and « Météorologie » stop at their maximum, running and queued levels included.
  const maxLevel = TECHNOLOGY_MAX_LEVEL[technology.code]
  const current = technologies.find(item => item.code === technology.code)
  const plannedLevel = (current?.level ?? 0)
    + (inProgress?.code === technology.code ? 1 : 0)
    + researchQueue.filter(item => item.technology_code === technology.code).length
  const atMaxLevel = maxLevel !== undefined && plannedLevel >= maxLevel

  const canResearch = (canStart || canEnqueue) && !atMaxLevel

  return <Button
    disabled={!canResearch}
    onClick={() => research.mutate(technology.code)}
  >
    {atMaxLevel ? 'Niveau maximum' : 'Rechercher'}
  </Button>
}
