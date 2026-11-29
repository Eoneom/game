import React from 'react'

import { Building } from '#types'
import { BuildingTranslations } from '#building/translations'
import { buildingImageSrc } from '#building/image'
import { Requirement } from '#requirement/index'
import { LayoutDetailsContent } from '#ui/layout/details/content'
import { LayoutDetailsAction } from '#ui/layout/details/action'
import { Cost } from '#cost/index'
import { BuildingDetailsMetadata } from '#building/details/metadata'
import { BuildingDetailsSection } from '#building/details/section'
import { BuildingDetailsUpgrade } from '#building/details/upgrade'
import { BuildingDetailsWarning } from '#building/details/warning'
import { isLevelCappedBuilding } from '#building/layer'
import { useGetCity } from '#city/hooks'
import { EntityThumb } from '#ui/entity-thumb'
import { BuildingCode, isCommandCenterBuilding, isConsumingBuilding, isProductionBuilding, isReliquaryBuilding } from '@eoneom/api-client'
import { RelicPanel } from '#relic/panel'
import { TerraformStationPanel } from '#terraform/city-panel'

interface Props {
  cityId: string
  building: Building
}

export const BuildingDetails: React.FC<Props> = ({ cityId, building }) => {
  const { data: city } = useGetCity(cityId)
  const { name, description, effect } = BuildingTranslations[building.code]
  const capped = isLevelCappedBuilding(building.code)
  const energyUpgradeWarning =
    isProductionBuilding(building) || isConsumingBuilding(building) || isCommandCenterBuilding(building) || isReliquaryBuilding(building)
      ? building.metadata.energy_upgrade_warning
      : false

  return <>
    <LayoutDetailsContent>
      <div className="flex gap-4">
        <EntityThumb src={buildingImageSrc(building.code)} alt="" />
        <div className="min-w-0 flex-1 space-y-2">
          <h2>{name}</h2>
          <p>{effect}</p>
        </div>
      </div>
    </LayoutDetailsContent>

    <LayoutDetailsAction>
      <Requirement
        cityId={cityId}
        requirements={building.requirement}
        building_levels_used={capped ? city?.building_levels_used : undefined}
        building_levels_capacity={capped ? city?.maximum_building_levels : undefined}
      />
      <Cost cityId={cityId} {...building.upgrade_cost} />
      <BuildingDetailsUpgrade cityId={cityId} building={building} />
      <BuildingDetailsWarning energyUpgradeWarning={energyUpgradeWarning} />
    </LayoutDetailsAction>

    <LayoutDetailsContent>
      <BuildingDetailsMetadata building={building} />
      <BuildingDetailsSection>
        <p className="description">{description}</p>
      </BuildingDetailsSection>
    </LayoutDetailsContent>

    {building.code === BuildingCode.RELIQUARY && (
      <LayoutDetailsContent>
        <RelicPanel cityId={cityId} />
      </LayoutDetailsContent>
    )}

    {building.code === BuildingCode.TERRAFORMING_STATION && (
      <LayoutDetailsContent>
        <TerraformStationPanel cityId={cityId} />
      </LayoutDetailsContent>
    )}
  </>
}
