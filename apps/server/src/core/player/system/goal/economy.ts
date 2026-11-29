import { BuildingCode } from '#core/building/constant/code'
import {
  building_energy_consumption,
  type ConsumingBuildingCode,
} from '#core/building/constant/energy'
import { BuildingService } from '#core/building/service'
import { PricingService } from '#core/pricing/service'
import { TechnologyCode } from '#core/technology/constant/code'
import { TechnologyService } from '#core/technology/service'
import { SYSTEM_DEFICIT_WEIGHT_MAX } from '#core/player/system/constants'
import type { AiDeficits } from '#core/player/system/goal/deficit'
import type {
  AiCity,
  AiState,
} from '#core/player/system/goal/type'
import { gameTimeScale } from '#shared/game-time-scale'
import type { Resource } from '#shared/resource'

/** A producer upgrade pays back within this many game hours (core economy, slice 058 §4). */
const SYSTEM_PRODUCER_PAYBACK_HOURS = 24

/** Warehouses are raised once the stock passes this share (016 pressure, kept). */
const SYSTEM_WAREHOUSE_PRESSURE_FILL_RATIO = 0.85

/** A cost above this share of the warehouse needs a bigger warehouse first. */
const SYSTEM_WAREHOUSE_COST_RATIO = 0.95

const isConsuming = (code: BuildingCode): code is ConsumingBuildingCode => code in building_energy_consumption

/** Energy supply at the city's projected solar level. */
function projectedEnergySupply(city: AiCity, state: AiState, extra_solar_levels = 0): number {
  return BuildingService.getEnergy({
    level: (city.projected[BuildingCode.SOLAR_PANEL] ?? 0) + extra_solar_levels,
    coefficient: city.cell.solar,
    efficiency_level: state.technologies[TechnologyCode.PHOTOVOLTAIC_OPTIMIZATION] ?? 0,
  })
}

/** Energy consumption at the city's projected levels, plus one more level of `extra` when given. */
function projectedEnergyConsumption(city: AiCity, extra?: BuildingCode): number {
  let total = 0
  for (const code of Object.keys(building_energy_consumption) as ConsumingBuildingCode[]) {
    const level = (city.projected[code] ?? 0) + (code === extra ? 1 : 0)
    total += BuildingService.getEnergyConsumption({
      code,
      level,
    })
  }
  return total
}

/** Raising `code` one level would leave the city short of energy (projected levels). */
export function needsSolarBefore(city: AiCity, state: AiState, code: BuildingCode): boolean {
  if (!isConsuming(code)) {
    return false
  }
  return projectedEnergyConsumption(city, code) > projectedEnergySupply(city, state)
}

/** The city is (or will be) short of energy at its projected levels. */
function isEnergyShort(city: AiCity, state: AiState): boolean {
  return city.production_energy_ratio < 1 || projectedEnergyConsumption(city) > projectedEnergySupply(city, state)
}

const storageMultiplier = (state: AiState): number => TechnologyService.getBonusMultiplier({
  code: TechnologyCode.STORAGE_COMPRESSION,
  level: state.technologies[TechnologyCode.STORAGE_COMPRESSION] ?? 0,
})

/** Warehouse capacity at the projected warehouse levels. */
function projectedCapacity(city: AiCity, state: AiState): { plastic: number, mushroom: number } {
  const multiplier = storageMultiplier(state)
  return {
    plastic: BuildingService.getWarehouseCapacity({
      code: BuildingCode.PLASTIC_WAREHOUSE,
      level: city.projected[BuildingCode.PLASTIC_WAREHOUSE] ?? 0,
    }) * multiplier,
    mushroom: BuildingService.getWarehouseCapacity({
      code: BuildingCode.MUSHROOM_WAREHOUSE,
      level: city.projected[BuildingCode.MUSHROOM_WAREHOUSE] ?? 0,
    }) * multiplier,
  }
}

/** The warehouse a cost does not fit in (projected capacity), `null` when it fits. */
export function warehouseFor(city: AiCity, state: AiState, cost: Resource): BuildingCode.PLASTIC_WAREHOUSE | BuildingCode.MUSHROOM_WAREHOUSE | null {
  const capacity = projectedCapacity(city, state)
  if (cost.plastic > capacity.plastic * SYSTEM_WAREHOUSE_COST_RATIO) {
    return BuildingCode.PLASTIC_WAREHOUSE
  }
  if (cost.mushroom > capacity.mushroom * SYSTEM_WAREHOUSE_COST_RATIO) {
    return BuildingCode.MUSHROOM_WAREHOUSE
  }
  return null
}

export function buildingCost(city: AiCity, state: AiState, code: BuildingCode, level: number): Resource {
  return PricingService.getBuildingLevelCost({
    code,
    level,
    architecture_level: state.technologies[TechnologyCode.ARCHITECTURE] ?? 0,
  }).resource
}

const productionBuildingFor = {
  plastic: BuildingCode.RECYCLING_PLANT,
  mushroom: BuildingCode.MUSHROOM_FARM,
} as const

/**
 * Game hours an upgrade of a producer takes to pay back: cost value over the production it adds (cell coefficient,
 * game time scale removed).
 */
function producerPaybackHours(city: AiCity, state: AiState, resource: 'plastic' | 'mushroom'): number {
  const code = productionBuildingFor[resource]
  const level = city.projected[code] ?? 0
  const coefficients = {
    plastic: city.cell.plastic,
    mushroom: city.cell.mushroom,
    plasma: 1,
    water: city.cell.water,
  }
  const added_per_real_second = BuildingService.getEarningsBySecond({
    code,
    level: level + 1,
    coefficients,
  }) - BuildingService.getEarningsBySecond({
    code,
    level,
    coefficients,
  })
  const added_per_game_hour = added_per_real_second * 3600 / gameTimeScale
  if (added_per_game_hour <= 0) {
    return Number.POSITIVE_INFINITY
  }
  const cost = buildingCost(city, state, code, level + 1)
  return (cost.plastic + cost.mushroom) / added_per_game_hour
}

type EconomyUpgrade = {
  building: BuildingCode
  level: number
  reason: string
}

/**
 * The economy upgrade a city needs most (§4 « balanced by need »): energy when short, a warehouse under pressure,
 * then the producer of the heavier deficit while it pays back within 24 game hours. `ahead` (building levels at the
 * pacing target) keeps only the fixes (energy, warehouses, the producer the top goal waits for).
 */
export function pickEconomyUpgrade({
  city,
  state,
  deficits,
  ahead,
}: {
  city: AiCity
  state: AiState
  deficits: AiDeficits
  ahead: boolean
}): EconomyUpgrade | null {
  const next = (code: BuildingCode) => (city.projected[code] ?? 0) + 1
  if (isEnergyShort(city, state)) {
    return {
      building: BuildingCode.SOLAR_PANEL,
      level: next(BuildingCode.SOLAR_PANEL),
      reason: 'énergie',
    }
  }
  const capacity = projectedCapacity(city, state)
  if (city.stock.plastic >= capacity.plastic * SYSTEM_WAREHOUSE_PRESSURE_FILL_RATIO) {
    return {
      building: BuildingCode.PLASTIC_WAREHOUSE,
      level: next(BuildingCode.PLASTIC_WAREHOUSE),
      reason: 'entrepôt plein',
    }
  }
  if (city.stock.mushroom >= capacity.mushroom * SYSTEM_WAREHOUSE_PRESSURE_FILL_RATIO) {
    return {
      building: BuildingCode.MUSHROOM_WAREHOUSE,
      level: next(BuildingCode.MUSHROOM_WAREHOUSE),
      reason: 'entrepôt plein',
    }
  }
  const producers = ([
    'plastic',
    'mushroom',
  ] as const)
    .map(resource => ({
      resource,
      weight: deficits.weights[resource],
      payback: producerPaybackHours(city, state, resource),
      level: city.projected[productionBuildingFor[resource]] ?? 0,
    }))
    .filter(entry => entry.payback <= SYSTEM_PRODUCER_PAYBACK_HOURS)
    // At the pacing target only a producer the top goal waits for is raised.
    .filter(entry => !ahead || entry.weight >= SYSTEM_DEFICIT_WEIGHT_MAX)
    // Heavier deficit first; at equal need the lower level, so both stay aligned.
    .sort((left, right) => right.weight - left.weight || left.level - right.level)
  const producer = producers[0]
  if (!producer) {
    return null
  }
  const code = productionBuildingFor[producer.resource]
  if (needsSolarBefore(city, state, code)) {
    return {
      building: BuildingCode.SOLAR_PANEL,
      level: next(BuildingCode.SOLAR_PANEL),
      reason: 'énergie',
    }
  }
  return {
    building: code,
    level: next(code),
    reason: producer.weight > 1 ? `déficit ${producer.resource === 'plastic' ? 'plastique' : 'champignon'}` : 'production',
  }
}

/** Economy technologies the AI researches as upkeep, in order, with the level each aims for. */
export const SYSTEM_ECONOMY_RESEARCH: readonly { technology: TechnologyCode, level: number }[] = [
  {
    technology: TechnologyCode.ARCHITECTURE,
    level: 3,
  },
  {
    technology: TechnologyCode.OUTPOST_LOGISTICS,
    level: 2,
  },
  {
    technology: TechnologyCode.AGRONOMY,
    level: 2,
  },
  {
    technology: TechnologyCode.ADVANCED_RECYCLING,
    level: 2,
  },
  {
    technology: TechnologyCode.ARCHITECTURE,
    level: 5,
  },
  {
    technology: TechnologyCode.STORAGE_COMPRESSION,
    level: 2,
  },
  {
    technology: TechnologyCode.PHOTOVOLTAIC_OPTIMIZATION,
    level: 3,
  },
  {
    technology: TechnologyCode.DETECTION,
    level: 2,
  },
  {
    technology: TechnologyCode.AGRONOMY,
    level: 5,
  },
  {
    technology: TechnologyCode.ADVANCED_RECYCLING,
    level: 5,
  },
  {
    technology: TechnologyCode.OUTPOST_LOGISTICS,
    level: 5,
  },
]
