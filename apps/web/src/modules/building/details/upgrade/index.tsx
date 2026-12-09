import React from 'react'
import { BUILDING_UPGRADE_QUEUE_LIMIT, BuildingCode, RADIATION_DOME_MAX_LEVEL, isCityExtensionBuilding, isReliquaryBuilding } from '@eoneom/api-client'

import { Building, BuildingItem } from '#types'
import { Button } from '#ui/button'
import { hasEnoughResources } from '#city/helper'
import { useRequirement } from '#requirement/hook'
import { useGetCity } from '#city/hooks'
import { useListBuildings, useUpgradeBuilding } from '#building/hooks'
import { isLevelCappedBuilding } from '#building/layer'

interface Props {
  cityId: string
  building: Building
}

export const BuildingDetailsUpgrade: React.FC<Props> = ({ cityId, building }) => {
  const { data: city } = useGetCity(cityId)
  const { data } = useListBuildings(cityId)
  const buildings = data?.buildings ?? []
  const upgradeQueue = data?.upgrade_queue ?? []
  const upgrade = useUpgradeBuilding(cityId)
  const { isRequirementMet } = useRequirement({ cityId, requirement: building.requirement })

  const inProgress = buildings.find(
    (b): b is Extract<BuildingItem, { upgrade_at: number }> => 'upgrade_at' in b
  )

  const canStart = !inProgress &&
    city != null &&
    (!isLevelCappedBuilding(building.code) || city.building_levels_used < city.maximum_building_levels) &&
    hasEnoughResources({ city, cost: building.upgrade_cost }) &&
    isRequirementMet

  const canEnqueue = Boolean(inProgress) && upgradeQueue.length < BUILDING_UPGRADE_QUEUE_LIMIT

  // Slice 050: the Reliquaire stops at level 5; slice 074: the Agrandissement at level 6; slice 076: the Coupole at 5.
  const atMaxLevel = ((isReliquaryBuilding(building) || isCityExtensionBuilding(building))
    && building.metadata.max_level !== null && building.level >= building.metadata.max_level)
    || (building.code === BuildingCode.RADIATION_DOME && building.level >= RADIATION_DOME_MAX_LEVEL)
  const canBuild = (canStart || canEnqueue) && !atMaxLevel

  return <Button
    disabled={!canBuild}
    onClick={() => upgrade.mutate(building.code)}
  >
    {atMaxLevel ? 'Niveau maximum' : 'Construire'}
  </Button>
}
