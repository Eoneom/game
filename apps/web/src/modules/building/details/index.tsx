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
import { EntityHero } from '#ui/entity-hero'
import { LoreText } from '#ui/lore-text'
import { BuildingCode, isCommandCenterBuilding, isConsumingBuilding, isProductionBuilding, isReliquaryBuilding } from '@eoneom/api-client'
import { RelicPanel } from '#relic/panel'
import { TerraformStationPanel } from '#terraform/city-panel'
import { refectoryEffectLine } from '#troop/upkeep/format'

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
      <EntityHero src={buildingImageSrc(building.code)} alt="" />
      <div className="space-y-2">
        <h2>{name}</h2>
        <p>{effect}</p>
        {building.code === BuildingCode.REFECTORY && <p>{refectoryEffectLine(building.level)}</p>}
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
        <LoreText>{description}</LoreText>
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
