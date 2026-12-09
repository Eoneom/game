import { BuildingCode } from '#core/building/constant/code'
import { BuildingService } from '#core/building/service'
import type { FactionCode } from '#core/faction/constant/code'
import {
  RelicModifiers,
  type RelicProductionLine,
} from '#core/relic/modifiers'
import type { ActiveRelicEffect } from '#core/relic/type'
import { TechnologyCode } from '#core/technology/constant/code'
import { TechnologyService } from '#core/technology/service'
import type {
  Resource,
  WarehouseCapacity,
} from '#shared/resource'
import {
  multiply,
  NEUTRAL_RESOURCE_MULTIPLIER,
  productionFactionMultipliers,
  productionTechnologyMultipliers,
  type ProductionWorldEventLine,
  productionWorldEvents,
  roundToCent,
  technologyLevel,
  type TechnologyLevels,
  type WorldEventProductionModifiers,
  worldEventResourceMultiplier,
} from '#core/production/multipliers'

/** Building levels by code; a code without a row is level 0. */
export type BuildingLevels = Partial<Record<BuildingCode, number>>

/**
 * Everything a city's production depends on (slice 072 §4.2), loaded once per pulse for every city, or for one city by
 * the reads. No I/O here: the loader in `app/service/production.ts` builds it.
 */
export interface CityProductionInput {
  city_id: string
  building_levels: BuildingLevels
  /** Technologies of the player the production is read for (the owner, at the pulse). */
  technology_levels: TechnologyLevels
  /** « Stockage compressé » of the city's owner: warehouses follow the owner whoever reads them. */
  owner_storage_compression_level: number
  faction_code: FactionCode
  /** Guild water production multiplier (Marchands boost, slice 056); 1 without. */
  guild_water_production: number
  /** Relic effects of that player now (slice 050); filtered to this city by the functions below. */
  relic_effects: ActiveRelicEffect[]
  /** Effective coefficients of the city's cell (base + terraforming, slice 060). */
  cell: {
    resource_coefficient: Resource
    solar_coefficient: number
  }
  /** World events over the cell at the instant read (slices 053, 071, 076): storm, Embellies, clear-sky solar factor. */
  world_event: WorldEventProductionModifiers
}

interface CityEnergyConsumption {
  energy_consumption: number
  non_production_consumption: number
  production_consumption: number
}

export interface CityEnergyConsumptionBreakdown extends CityEnergyConsumption {
  production_energy_ratio: number
  energy_supply: number
}

export interface CityEnergyBreakdown {
  energy: number
  pre_cell_energy: number
  neutral_photovoltaic_energy: number
  cell_solar_coefficient: number
  photovoltaic_optimization_level: number
}

export interface CityProductionBreakdown {
  earnings_per_second: Resource
  pre_cell_earnings_per_second: Resource
  cell_resource_coefficient: Resource
  technology_production_multiplier: Resource
  /** Faction production modifier (slice 036); neutral (1) for most factions. */
  faction_production_multiplier: Resource
  /** Product of the relic production multipliers of this city (slice 050); neutral (1) without relics. */
  relic_production_multiplier: Resource
  /** One « Relique » line per relic effect on this city's production. */
  relic_production_lines: RelicProductionLine[]
  /** One line per world event over the city (slice 076): storm (with the Coupole level), Embellies. */
  world_events: ProductionWorldEventLine[]
  production_energy_ratio: number
}

const level = (levels: BuildingLevels, code: BuildingCode): number => levels[code] ?? 0

const NEUTRAL_SOLAR_COEFFICIENT = 1

/** Energy used by the producing and the other consuming buildings, before relics. */
const rawEnergyConsumption = (levels: BuildingLevels): CityEnergyConsumption => {
  const consumption = (code: Parameters<typeof BuildingService.getEnergyConsumption>[0]['code']) => BuildingService.getEnergyConsumption({
    code,
    level: level(levels, code),
  })
  const production_consumption = consumption(BuildingCode.RECYCLING_PLANT)
    + consumption(BuildingCode.MUSHROOM_FARM)
    + consumption(BuildingCode.CENTRAL_INDUCTOR)
    + consumption(BuildingCode.WATER_PURIFIER)
  const non_production_consumption = consumption(BuildingCode.RESEARCH_LAB)
    + consumption(BuildingCode.CLONING_FACTORY)
    + consumption(BuildingCode.COMMAND_CENTER)
    + consumption(BuildingCode.RELIQUARY)
  return {
    energy_consumption: production_consumption + non_production_consumption,
    non_production_consumption,
    production_consumption,
  }
}

/** Consumption of the city, with its relic energy consumption multipliers on every consuming building (slice 050). */
const cityEnergyConsumption = (input: CityProductionInput): CityEnergyConsumption => {
  const relic_energy = RelicModifiers.energyConsumption(input.relic_effects, input.city_id)
  const raw = rawEnergyConsumption(input.building_levels)
  return relic_energy === 1
    ? raw
    : {
      energy_consumption: raw.energy_consumption * relic_energy,
      non_production_consumption: raw.non_production_consumption * relic_energy,
      production_consumption: raw.production_consumption * relic_energy,
    }
}

type WorldEventsOption = { world_events?: boolean }

/** The Coupole antiradiations level of the city (slice 076). */
const domeLevel = (input: CityProductionInput): number => level(input.building_levels, BuildingCode.RADIATION_DOME)

/**
 * Solar supply of the city, and the same panels on a neutral cell and without « Optimisation photovoltaïque ». A clear
 * sky multiplies the cell's solar coefficient (slice 076) unless `world_events` is false; the neutral figures stay
 * without it.
 */
export const cityEnergyBreakdown = (input: CityProductionInput, { world_events = true }: WorldEventsOption = {}): CityEnergyBreakdown => {
  const solar_panel_level = level(input.building_levels, BuildingCode.SOLAR_PANEL)
  const efficiency_level = technologyLevel(input.technology_levels, TechnologyCode.PHOTOVOLTAIC_OPTIMIZATION)
  const cell_solar_coefficient = input.cell.solar_coefficient * (world_events ? input.world_event.solar : 1)
  return {
    energy: BuildingService.getEnergy({
      level: solar_panel_level,
      coefficient: cell_solar_coefficient,
      efficiency_level,
    }),
    pre_cell_energy: BuildingService.getEnergy({
      level: solar_panel_level,
      coefficient: NEUTRAL_SOLAR_COEFFICIENT,
      efficiency_level,
    }),
    neutral_photovoltaic_energy: BuildingService.getEnergy({
      level: solar_panel_level,
      coefficient: NEUTRAL_SOLAR_COEFFICIENT,
      efficiency_level: 0,
    }),
    cell_solar_coefficient,
    photovoltaic_optimization_level: efficiency_level,
  }
}

/** Consumption, supply and the share of the production buildings' needs the supply covers. */
export const cityEnergyConsumptionBreakdown = (input: CityProductionInput, options: WorldEventsOption = {}): CityEnergyConsumptionBreakdown => {
  const consumption = cityEnergyConsumption(input)
  const { energy } = cityEnergyBreakdown(input, options)
  return {
    ...consumption,
    production_energy_ratio: BuildingService.getProductionEnergyRatio({
      supply: energy,
      non_production_consumption: consumption.non_production_consumption,
      production_consumption: consumption.production_consumption,
    }),
    energy_supply: energy,
  }
}

/** The four production buildings' rates: cell × technology × (faction × relics × world events), × the energy ratio. */
const cityRates = ({
  input,
  owner_multiplier,
  technology_multiplier,
  production_energy_ratio,
}: {
  input: CityProductionInput
  owner_multiplier: Resource
  technology_multiplier: Resource
  production_energy_ratio: number
}): Resource => {
  const levels = input.building_levels
  const coefficients = input.cell.resource_coefficient
  const plastic = BuildingService.getEarningsBySecond({
    code: BuildingCode.RECYCLING_PLANT,
    level: level(levels, BuildingCode.RECYCLING_PLANT),
    coefficients,
    technology_multiplier: technology_multiplier.plastic,
    faction_multiplier: owner_multiplier.plastic,
  }) * production_energy_ratio
  const mushroom = BuildingService.getEarningsBySecond({
    level: level(levels, BuildingCode.MUSHROOM_FARM),
    code: BuildingCode.MUSHROOM_FARM,
    coefficients,
    technology_multiplier: technology_multiplier.mushroom,
    faction_multiplier: owner_multiplier.mushroom,
  }) * production_energy_ratio
  const plasma = BuildingService.getEarningsBySecond({
    code: BuildingCode.CENTRAL_INDUCTOR,
    level: level(levels, BuildingCode.CENTRAL_INDUCTOR),
    coefficients,
    technology_multiplier: technology_multiplier.plasma,
    faction_multiplier: owner_multiplier.plasma,
  }) * production_energy_ratio
  // Water (slice 035) has no Économie technology.
  const water = BuildingService.getEarningsBySecond({
    code: BuildingCode.WATER_PURIFIER,
    level: level(levels, BuildingCode.WATER_PURIFIER),
    coefficients,
    faction_multiplier: owner_multiplier.water,
  }) * production_energy_ratio
  return roundToCent({
    plastic,
    mushroom,
    plasma,
    water,
  })
}

/**
 * Earnings per second of the city, rounded to the cent. Relic production multipliers stack multiplicatively with
 * technologies and the faction (slice 050), and so do the world events over the city (slices 053, 076: the storm less
 * the Coupole, the Embellies, the clear sky's solar factor) unless `world_events` is false (rewards based on
 * production and the Ensemencement cost ignore them).
 */
export const cityEarningsPerSecond = (input: CityProductionInput, { world_events = true }: WorldEventsOption = {}): Resource => {
  const faction = productionFactionMultipliers(input)
  const owner = multiply(faction, RelicModifiers.production(input.relic_effects, input.city_id))
  return cityRates({
    input,
    owner_multiplier: world_events ? multiply(owner, worldEventResourceMultiplier(input.world_event, domeLevel(input))) : owner,
    technology_multiplier: productionTechnologyMultipliers(input.technology_levels),
    production_energy_ratio: cityEnergyConsumptionBreakdown(input, { world_events }).production_energy_ratio,
  })
}

/** The production lines of the city page: rates, rates on a neutral cell, and every multiplier. */
export const cityProductionBreakdown = (input: CityProductionInput): CityProductionBreakdown => {
  const levels = input.building_levels
  const technology_production_multiplier = productionTechnologyMultipliers(input.technology_levels)
  const faction_production_multiplier = productionFactionMultipliers(input)
  const relic_production_multiplier = RelicModifiers.production(input.relic_effects, input.city_id)
  const relic_production_lines = RelicModifiers.productionLines(input.relic_effects, input.city_id)
  const dome_level = domeLevel(input)
  const world_events = productionWorldEvents(input.world_event, { dome_level })
  const { production_energy_ratio } = cityEnergyConsumptionBreakdown(input)
  const preCell = (code: BuildingCode.RECYCLING_PLANT | BuildingCode.MUSHROOM_FARM | BuildingCode.CENTRAL_INDUCTOR | BuildingCode.WATER_PURIFIER) => BuildingService.getEarningsBySecond({
    code,
    level: level(levels, code),
    coefficients: NEUTRAL_RESOURCE_MULTIPLIER,
  })
  return {
    earnings_per_second: cityRates({
      input,
      owner_multiplier: multiply(multiply(faction_production_multiplier, relic_production_multiplier), worldEventResourceMultiplier(input.world_event, dome_level)),
      technology_multiplier: technology_production_multiplier,
      production_energy_ratio,
    }),
    pre_cell_earnings_per_second: {
      plastic: preCell(BuildingCode.RECYCLING_PLANT),
      mushroom: preCell(BuildingCode.MUSHROOM_FARM),
      plasma: preCell(BuildingCode.CENTRAL_INDUCTOR),
      water: preCell(BuildingCode.WATER_PURIFIER),
    },
    cell_resource_coefficient: input.cell.resource_coefficient,
    technology_production_multiplier,
    faction_production_multiplier,
    relic_production_multiplier,
    relic_production_lines,
    world_events,
    production_energy_ratio,
  }
}

/** Plastic and mushroom warehouses, × the owner's « Stockage compressé »; plasma and water are not capped. */
export const cityWarehousesCapacity = ({
  building_levels,
  owner_storage_compression_level,
}: Pick<CityProductionInput, 'building_levels' | 'owner_storage_compression_level'>): WarehouseCapacity => {
  const compression_multiplier = TechnologyService.getBonusMultiplier({
    code: TechnologyCode.STORAGE_COMPRESSION,
    level: owner_storage_compression_level,
  })
  return {
    mushroom: BuildingService.getWarehouseCapacity({
      level: level(building_levels, BuildingCode.MUSHROOM_WAREHOUSE),
      code: BuildingCode.MUSHROOM_WAREHOUSE,
    }) * compression_multiplier,
    plastic: BuildingService.getWarehouseCapacity({
      level: level(building_levels, BuildingCode.PLASTIC_WAREHOUSE),
      code: BuildingCode.PLASTIC_WAREHOUSE,
    }) * compression_multiplier,
  }
}
