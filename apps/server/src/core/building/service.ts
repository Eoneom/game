import { BuildingCode } from '#core/building/constant/code'
import {
  building_earnings,
  ProductionBuildingCode
} from '#core/building/constant/earnings'
import {
  building_energy,
  building_energy_consumption,
  ConsumingBuildingCode,
  SOLAR_EFFICIENCY_MULTIPLIER_PER_LEVEL
} from '#core/building/constant/energy'
import { getBuildingInitialLevel } from '#core/building/constant/initial-level'
import { building_order } from '#core/building/constant/order'
import { warehouses_capacity } from '#core/building/constant/warehouse-capacity'
import { underground_shelter_capacity } from '#core/building/constant/shelter-capacity'
import { TROOP_RECRUIT_QUEUE_LIMIT } from '#core/troop/constant/recruit-queue'
import { BuildingEntity } from '#core/building/entity'
import { id } from '#shared/identification'
import { Resource } from '#shared/resource'
import { gameTimeScale } from '#shared/game-time-scale'

export class BuildingService {
  static init({ city_id }: { city_id: string }): BuildingEntity[] {
    return Object.values(BuildingCode).map(code => {
      return BuildingEntity.create({
        id: id(),
        code,
        city_id,
        level: getBuildingInitialLevel(code)
      })
    })
  }

  static getEarningsBySecond({
    code,
    level,
    coefficients,
    technology_multiplier = 1,
    faction_multiplier = 1,
  }: {
    code: ProductionBuildingCode
    level: number
    coefficients: Resource
    /**
     * Économie technology bonus (slice 027), applied after cell coefficient and game time scale.
     * Water (slice 035) has none: callers pass 1.
     */
    technology_multiplier?: number
    /** Faction production modifier (slice 036): `rate × faction × (1 + tech)`. */
    faction_multiplier?: number
  }): number {
    if (level === 0) {
      return 0
    }

    const {
      base,
      multiplier
    } = building_earnings[code]
    const base_value = Math.pow(multiplier, level - 1) * base

    // Plasma uses a fixed cell coefficient of 1; the water purifier reads the cell's water coefficient (slice 055,
    // effective with terraforming since slice 060).
    const coefficient = code === BuildingCode.MUSHROOM_FARM
      ? coefficients.mushroom
      : code === BuildingCode.RECYCLING_PLANT
        ? coefficients.plastic
        : code === BuildingCode.WATER_PURIFIER
          ? coefficients.water ?? 1
          : 1
    const coefficient_value = base_value * coefficient

    const per_game_second = Math.round(coefficient_value * 100) / 100
    return Math.round(per_game_second * gameTimeScale * faction_multiplier * technology_multiplier * 100) / 100
  }

  static getEnergyConsumption({
    code,
    level
  }: {
    code: ConsumingBuildingCode
    level: number
  }): number {
    if (level === 0) {
      return 0
    }

    const {
      base,
      multiplier
    } = building_energy_consumption[code]

    return Math.round(Math.pow(multiplier, level - 1) * base)
  }

  static getProductionEnergyRatio({
    supply,
    non_production_consumption,
    production_consumption
  }: {
    supply: number
    non_production_consumption: number
    production_consumption: number
  }): number {
    if (production_consumption === 0) {
      return 1
    }

    const available = supply - non_production_consumption
    if (available <= 0) {
      return 0
    }

    return Math.min(1, available / production_consumption)
  }

  static wouldUpgradeExceedEnergySupply({
    supply,
    total_consumption,
    current_building_consumption,
    next_building_consumption
  }: {
    supply: number
    total_consumption: number
    current_building_consumption: number
    next_building_consumption: number
  }): boolean {
    const projected_total = total_consumption - current_building_consumption + next_building_consumption
    return projected_total > supply
  }

  static getEnergy({
    level,
    coefficient = 1,
    efficiency_level = 0
  }: {
    level: number
    coefficient?: number
    efficiency_level?: number
  }): number {
    if (level === 0) {
      return 0
    }

    const {
      base,
      multiplier
    } = building_energy[BuildingCode.SOLAR_PANEL]

    const raw = Math.pow(multiplier, level - 1) * base * coefficient
    const with_efficiency = raw * Math.pow(SOLAR_EFFICIENCY_MULTIPLIER_PER_LEVEL, efficiency_level)

    return Math.round(with_efficiency)
  }

  static getWarehouseCapacity({
    level,
    code
  }: {
    level: number
    code: BuildingCode.MUSHROOM_WAREHOUSE | BuildingCode.PLASTIC_WAREHOUSE
  }): number {
    const {
      multiplier,
      base
    } = warehouses_capacity[code]

    return Math.pow(multiplier, level)*base
  }

  /** Resources an `underground_shelter` of this level keeps out of loot; nothing at level 0. */
  static getShelteredResources({ level }: { level: number }): Resource {
    if (level <= 0) {
      return {
        plastic: 0,
        mushroom: 0,
        plasma: 0,
        water: 0
      }
    }

    const sheltered = (resource: keyof Resource): number => {
      const {
        base,
        multiplier
      } = underground_shelter_capacity[resource]
      // Trim float noise (2000 × 1.6² = 5120.000…01) before rounding up.
      return Math.ceil(Number((base * Math.pow(multiplier, level - 1)).toFixed(6)))
    }

    return {
      plastic: sheltered('plastic'),
      mushroom: sheltered('mushroom'),
      plasma: sheltered('plasma'),
      water: sheltered('water')
    }
  }

  /** Waiting recruitment slots in a city: none until its command center is built. */
  static getRecruitQueueLimit({ command_center_level }: { command_center_level: number }): number {
    return command_center_level >= 1 ? TROOP_RECRUIT_QUEUE_LIMIT : 0
  }

  static sortBuildings({ buildings }: { buildings: BuildingEntity[] }): BuildingEntity[] {
    return buildings.sort((a, b) => building_order[a.code] - building_order[b.code])
  }
}
