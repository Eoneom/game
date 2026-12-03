import React from 'react'
import type { Resource } from '@eoneom/api-client'

import { useGetCity } from '#city/hooks'
import { ResourceList } from '#ui/resource/resource-list'

/** A relic cost with its icons, short amounts against the city's stock saying what is missing (slice 067 §2.3). */
export const RelicCost: React.FC<{ cost: Partial<Resource>, cityId?: string }> = ({ cost, cityId }) => {
  const { data: city } = useGetCity(cityId)
  const available = city ? { plastic: city.plastic, mushroom: city.mushroom, plasma: city.plasma, water: city.water ?? 0 } : undefined
  return <ResourceList amounts={cost} available={available} empty={null} />
}
