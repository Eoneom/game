import { BuildingCode } from '@server-core/building/constant/code'
import type { TerraformTier } from '@server-core/terraform/type'
import { GenericResponse } from '../../response'
import { Requirement } from '../shared/requirement'

export interface BuildingGetRequest {
  city_id: string
  building_code: BuildingCode
}

type BaseBuilding = {
  code: BuildingCode
  level: number
  upgrade_cost: {
    plastic: number
    mushroom: number
    plasma: number
    duration: number
  }
  requirement: Requirement
  metadata: Record<string, unknown>
} & (
  | { upgrade_at: number; upgrade_started_at: number }
  | { upgrade_at?: undefined; upgrade_started_at?: undefined }
)

export type WarehouseBuilding = BaseBuilding & { metadata: { current_capacity: number, next_capacity: number } }
export const isWarehouseBuilding = (b: BaseBuilding): b is WarehouseBuilding => {
  return b.code === BuildingCode.PLASTIC_WAREHOUSE || b.code === BuildingCode.MUSHROOM_WAREHOUSE
}

export type ProductionBuilding = BaseBuilding & {
  metadata: {
    current_production: number
    next_production: number
    current_consumption: number
    next_consumption: number
    energy_upgrade_warning: boolean
  }
}
export const isProductionBuilding = (b: BaseBuilding): b is ProductionBuilding => {
  return b.code === BuildingCode.RECYCLING_PLANT ||
    b.code === BuildingCode.MUSHROOM_FARM ||
    b.code === BuildingCode.CENTRAL_INDUCTOR ||
    b.code === BuildingCode.WATER_PURIFIER
}

export type ConsumingBuilding = BaseBuilding & {
  metadata: {
    current_consumption: number
    next_consumption: number
    energy_upgrade_warning: boolean
  }
}
export const isConsumingBuilding = (b: BaseBuilding): b is ConsumingBuilding => {
  return b.code === BuildingCode.RESEARCH_LAB || b.code === BuildingCode.CLONING_FACTORY
}

export type CommandCenterBuilding = BaseBuilding & {
  metadata: {
    current_consumption: number
    next_consumption: number
    energy_upgrade_warning: boolean
    /** Movements this city's command center adds to the player cap (its level). */
    current_movement_bonus: number
    next_movement_bonus: number
    /** Player-wide cap: `5 + Σ command_center level`. */
    movement_limit: number
    /** Waiting recruitment slots in this city (0 at level 0). */
    recruit_queue_limit: number
  }
}
export const isCommandCenterBuilding = (b: BaseBuilding): b is CommandCenterBuilding => {
  return b.code === BuildingCode.COMMAND_CENTER
}

type ShelteredResources = {
  plastic: number
  mushroom: number
  plasma: number
  water: number
}

export type ShelterBuilding = BaseBuilding & {
  metadata: {
    current_sheltered: ShelteredResources
    next_sheltered: ShelteredResources
  }
}
export const isShelterBuilding = (b: BaseBuilding): b is ShelterBuilding => {
  return b.code === BuildingCode.UNDERGROUND_SHELTER
}

export type EnergyBuilding = BaseBuilding & { metadata: { current_energy: number, next_energy: number } }
export const isEnergyBuilding = (b: BaseBuilding): b is EnergyBuilding => {
  return b.code === BuildingCode.SOLAR_PANEL
}

/** Faction exchange (slice 035): open orders per city = level. */
export type TradingPostBuilding = BaseBuilding & {
  metadata: {
    open_order_count: number
    current_open_order_limit: number
    next_open_order_limit: number
  }
}
export const isTradingPostBuilding = (b: BaseBuilding): b is TradingPostBuilding => {
  return b.code === BuildingCode.TRADING_POST
}

/** Relics (slice 050): Reliquaire theft protection per level, max level 5. */
export type ReliquaryBuilding = BaseBuilding & {
  metadata: {
    current_consumption: number
    next_consumption: number
    energy_upgrade_warning: boolean
    max_level: number | null
    /** Share removed from the theft chance (0.08 per level). */
    current_theft_protection: number
    next_theft_protection: number
  }
}
export const isReliquaryBuilding = (b: BaseBuilding): b is ReliquaryBuilding => {
  return b.code === BuildingCode.RELIQUARY
}

/** Terraforming (slice 060): tiers unlocked at levels 1 / 4 / 8, levels 9–10 shorten projects by 5 % each. */
export type TerraformingStationBuilding = BaseBuilding & {
  metadata: {
    max_level: number | null
    current_tiers: TerraformTier[]
    next_tiers: TerraformTier[]
    /** Project duration multiplier (1, 0.95, 0.9). */
    current_duration_multiplier: number
    next_duration_multiplier: number
  }
}
export const isTerraformingStationBuilding = (b: BaseBuilding): b is TerraformingStationBuilding => {
  return b.code === BuildingCode.TERRAFORMING_STATION
}

/** Agrandissement (slice 074): the city's building level cap now and after the next level, max level 6. */
export type CityExtensionBuilding = BaseBuilding & {
  metadata: {
    max_level: number | null
    current_maximum_building_levels: number
    next_maximum_building_levels: number
  }
}
export const isCityExtensionBuilding = (b: BaseBuilding): b is CityExtensionBuilding => {
  return b.code === BuildingCode.CITY_EXTENSION
}

export type BuildingGetDataResponse = CityExtensionBuilding | TerraformingStationBuilding | ReliquaryBuilding | WarehouseBuilding | ProductionBuilding | EnergyBuilding | ConsumingBuilding | CommandCenterBuilding | ShelterBuilding | TradingPostBuilding | BaseBuilding

export type BuildingGetResponse = GenericResponse<BuildingGetDataResponse>
