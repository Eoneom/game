import { BuildingCode } from '#core/building/constant/code'
import { BuildingService } from '#core/building/service'
import { FactionCode } from '#core/faction/constant/code'
import type { ActiveRelicEffect } from '#core/relic/type'
import { TechnologyCode } from '#core/technology/constant/code'
import {
  cityEarningsPerSecond,
  cityEnergyBreakdown,
  cityEnergyConsumptionBreakdown,
  cityProductionBreakdown,
  cityWarehousesCapacity,
  type CityProductionInput,
} from '#core/production/city'
import { NEUTRAL_RESOURCE_MULTIPLIER } from '#core/production/multipliers'

const resource_coefficient = {
  plastic: 0.85,
  mushroom: 1.1,
  plasma: 1,
  water: 1,
}

const input = (overrides: Partial<CityProductionInput> = {}): CityProductionInput => ({
  city_id: 'city',
  building_levels: {
    [BuildingCode.MUSHROOM_FARM]: 2,
    [BuildingCode.RECYCLING_PLANT]: 1,
    [BuildingCode.SOLAR_PANEL]: 5,
  },
  technology_levels: {},
  owner_storage_compression_level: 0,
  faction_code: FactionCode.THE_CONFEDERATION,
  guild_water_production: 1,
  relic_effects: [],
  cell: {
    resource_coefficient,
    solar_coefficient: 1,
  },
  storm_multiplier: 1,
  ...overrides,
})

const effect = (relic_effect: object, city_id = 'city', revealed = true): ActiveRelicEffect => ({
  relic_code: 'strain_heart',
  power_id: 'heart.pulse',
  power_kind: 'passive',
  copy_id: 'copy',
  city_id,
  revealed,
  source: 'passive',
  effect: relic_effect as never,
})

/** Slice 072 §4.2: the city production formulas, moved out of `AppService` as pure functions. */
describe('city production', () => {
  it('the breakdown earnings are the gathered earnings', () => {
    expect(cityProductionBreakdown(input()).earnings_per_second).toEqual(cityEarningsPerSecond(input()))
  })

  it('exposes cell coefficients and pre-cell rates from BuildingService', () => {
    const breakdown = cityProductionBreakdown(input())
    expect(breakdown.cell_resource_coefficient).toEqual(resource_coefficient)
    expect(breakdown.pre_cell_earnings_per_second.plastic).toBe(BuildingService.getEarningsBySecond({
      code: BuildingCode.RECYCLING_PLANT,
      level: 1,
      coefficients: NEUTRAL_RESOURCE_MULTIPLIER,
    }))
    expect(breakdown.pre_cell_earnings_per_second.mushroom).toBe(BuildingService.getEarningsBySecond({
      code: BuildingCode.MUSHROOM_FARM,
      level: 2,
      coefficients: NEUTRAL_RESOURCE_MULTIPLIER,
    }))
    expect(breakdown.earnings_per_second.plastic).toBe(BuildingService.getEarningsBySecond({
      code: BuildingCode.RECYCLING_PLANT,
      level: 1,
      coefficients: resource_coefficient,
    }))
  })

  it('reduces earnings when energy supply is insufficient for production', () => {
    const levels = {
      [BuildingCode.MUSHROOM_FARM]: 3,
      [BuildingCode.RECYCLING_PLANT]: 3,
      [BuildingCode.RESEARCH_LAB]: 1,
      [BuildingCode.SOLAR_PANEL]: 1,
    }
    const earnings = cityEarningsPerSecond(input({ building_levels: levels }))
    expect(cityEnergyConsumptionBreakdown(input({ building_levels: levels })).production_energy_ratio).toBeLessThan(1)
    expect(earnings.plastic).toBeLessThan(BuildingService.getEarningsBySecond({
      code: BuildingCode.RECYCLING_PLANT,
      level: 3,
      coefficients: resource_coefficient,
    }))
    expect(earnings.mushroom).toBeLessThan(BuildingService.getEarningsBySecond({
      code: BuildingCode.MUSHROOM_FARM,
      level: 3,
      coefficients: resource_coefficient,
    }))
  })

  it('applies Économie technology multipliers to building earnings', () => {
    const breakdown = cityProductionBreakdown(input({
      building_levels: {
        [BuildingCode.MUSHROOM_FARM]: 2,
        [BuildingCode.RECYCLING_PLANT]: 3,
        [BuildingCode.CENTRAL_INDUCTOR]: 2,
        [BuildingCode.SOLAR_PANEL]: 20,
      },
      technology_levels: {
        [TechnologyCode.ADVANCED_RECYCLING]: 2,
        [TechnologyCode.AGRONOMY]: 4,
        [TechnologyCode.PLASMA_CONTAINMENT]: 3,
      },
    }))
    expect(breakdown.production_energy_ratio).toBe(1)
    expect(breakdown.technology_production_multiplier.plastic).toBeCloseTo(1.1)
    expect(breakdown.technology_production_multiplier.mushroom).toBeCloseTo(1.2)
    expect(breakdown.technology_production_multiplier.plasma).toBeCloseTo(1.15)
    expect(breakdown.earnings_per_second.plastic).toBe(BuildingService.getEarningsBySecond({
      code: BuildingCode.RECYCLING_PLANT,
      level: 3,
      coefficients: resource_coefficient,
      technology_multiplier: 1.1,
    }))
    expect(breakdown.earnings_per_second.mushroom).toBe(BuildingService.getEarningsBySecond({
      code: BuildingCode.MUSHROOM_FARM,
      level: 2,
      coefficients: resource_coefficient,
      technology_multiplier: 1.2,
    }))
    expect(breakdown.earnings_per_second.plasma).toBe(BuildingService.getEarningsBySecond({
      code: BuildingCode.CENTRAL_INDUCTOR,
      level: 2,
      coefficients: resource_coefficient,
      technology_multiplier: 1.15,
    }))
  })

  it('applies the Symbiose faction modifier on top of Économie technologies (slice 036)', () => {
    const breakdown = cityProductionBreakdown(input({
      building_levels: {
        [BuildingCode.MUSHROOM_FARM]: 4,
        [BuildingCode.RECYCLING_PLANT]: 4,
        [BuildingCode.CENTRAL_INDUCTOR]: 2,
        [BuildingCode.SOLAR_PANEL]: 20,
      },
      technology_levels: {
        [TechnologyCode.ADVANCED_RECYCLING]: 2,
        [TechnologyCode.AGRONOMY]: 4,
      },
      faction_code: FactionCode.THE_SYMBIOSIS,
    }))
    expect(breakdown.faction_production_multiplier).toEqual({
      plastic: 0.9,
      mushroom: 1.1,
      plasma: 1,
      water: 1,
    })
    // rate × faction × (1 + tech)
    expect(breakdown.earnings_per_second.mushroom).toBe(BuildingService.getEarningsBySecond({
      code: BuildingCode.MUSHROOM_FARM,
      level: 4,
      coefficients: resource_coefficient,
      technology_multiplier: 1.2,
      faction_multiplier: 1.1,
    }))
    expect(breakdown.earnings_per_second.plastic).toBe(BuildingService.getEarningsBySecond({
      code: BuildingCode.RECYCLING_PLANT,
      level: 4,
      coefficients: resource_coefficient,
      technology_multiplier: 1.1,
      faction_multiplier: 0.9,
    }))
    expect(breakdown.earnings_per_second.plasma).toBe(BuildingService.getEarningsBySecond({
      code: BuildingCode.CENTRAL_INDUCTOR,
      level: 2,
      coefficients: resource_coefficient,
    }))
  })

  it('produces water from the water purifier, unaffected by Économie technologies (slice 035), boosted by the Marchands (slice 056)', () => {
    const levels = {
      [BuildingCode.WATER_PURIFIER]: 3,
      [BuildingCode.SOLAR_PANEL]: 20,
    }
    const technology_levels = {
      [TechnologyCode.ADVANCED_RECYCLING]: 5,
      [TechnologyCode.AGRONOMY]: 5,
      [TechnologyCode.PLASMA_CONTAINMENT]: 5,
    }
    const breakdown = cityProductionBreakdown(input({
      building_levels: levels,
      technology_levels,
    }))
    expect(breakdown.technology_production_multiplier.water).toBe(1)
    expect(breakdown.earnings_per_second.water).toBe(BuildingService.getEarningsBySecond({
      code: BuildingCode.WATER_PURIFIER,
      level: 3,
      coefficients: resource_coefficient,
    }))
    expect(breakdown.earnings_per_second.water).toBeGreaterThan(0)
    expect(cityEnergyConsumptionBreakdown(input({ building_levels: levels })).production_consumption).toBe(BuildingService.getEnergyConsumption({
      code: BuildingCode.WATER_PURIFIER,
      level: 3,
    }))
    const boosted = cityProductionBreakdown(input({
      building_levels: levels,
      guild_water_production: 1.2,
    }))
    expect(boosted.faction_production_multiplier.water).toBe(1.2)
    expect(boosted.earnings_per_second.water).toBe(Math.round(BuildingService.getEarningsBySecond({
      code: BuildingCode.WATER_PURIFIER,
      level: 3,
      coefficients: resource_coefficient,
      faction_multiplier: 1.2,
    }) * 100) / 100)
  })

  it('stacks relic production and energy multipliers on the city (slice 050)', () => {
    const relic_effects = [
      effect({
        kind: 'production_multiplier',
        resource: 'mushroom',
        value: 1.2,
        scope: 'city',
      }),
      effect({
        kind: 'production_multiplier',
        resource: 'plastic',
        value: 0.9,
        scope: 'city',
      }, 'another-city'),
      effect({
        kind: 'energy_consumption_multiplier',
        value: 1.1,
      }, 'city', false),
    ]
    const base = cityProductionBreakdown(input())
    const breakdown = cityProductionBreakdown(input({ relic_effects }))
    expect(breakdown.relic_production_multiplier).toEqual({
      plastic: 1,
      mushroom: 1.2,
      plasma: 1,
      water: 1,
    })
    expect(breakdown.relic_production_lines.map(line => `${line.resource} × ${line.multiplier}`)).toEqual([ 'mushroom × 1.2' ])
    expect(breakdown.earnings_per_second.mushroom).toBeCloseTo(base.earnings_per_second.mushroom * 1.2, 1)
    expect(breakdown.earnings_per_second.plastic).toBe(base.earnings_per_second.plastic)
    expect(cityEnergyConsumptionBreakdown(input({ relic_effects })).energy_consumption).toBeCloseTo(cityEnergyConsumptionBreakdown(input()).energy_consumption * 1.1)
  })

  it('a storm multiplies the gathered earnings and shows a world event line; rewards may leave it out (slice 053)', () => {
    const stormed = input({ storm_multiplier: 0.7 })
    const breakdown = cityProductionBreakdown(stormed)
    expect(breakdown.world_event).toEqual({
      code: 'radioactive_storm',
      multiplier: 0.7,
    })
    expect(cityProductionBreakdown(input()).world_event).toBeNull()
    expect(cityEarningsPerSecond(stormed)).toEqual(breakdown.earnings_per_second)
    expect(cityEarningsPerSecond(stormed, { world_events: false })).toEqual(cityEarningsPerSecond(input()))
    expect(breakdown.earnings_per_second.mushroom).toBeLessThan(cityEarningsPerSecond(input()).mushroom)
  })

  it('solar energy follows the cell and « Optimisation photovoltaïque »', () => {
    const energy = cityEnergyBreakdown(input({
      technology_levels: { [TechnologyCode.PHOTOVOLTAIC_OPTIMIZATION]: 2 },
      cell: {
        resource_coefficient,
        solar_coefficient: 1.3,
      },
    }))
    expect(energy.cell_solar_coefficient).toBe(1.3)
    expect(energy.photovoltaic_optimization_level).toBe(2)
    expect(energy.neutral_photovoltaic_energy).toBe(BuildingService.getEnergy({ level: 5 }))
    expect(energy.pre_cell_energy).toBe(BuildingService.getEnergy({
      level: 5,
      efficiency_level: 2,
    }))
    expect(energy.energy).toBe(BuildingService.getEnergy({
      level: 5,
      coefficient: 1.3,
      efficiency_level: 2,
    }))
  })

  it('warehouses match BuildingService, scaled by the owner\'s « Stockage compressé »', () => {
    const building_levels = {
      [BuildingCode.MUSHROOM_WAREHOUSE]: 3,
      [BuildingCode.PLASTIC_WAREHOUSE]: 2,
    }
    expect(cityWarehousesCapacity({
      building_levels,
      owner_storage_compression_level: 0,
    })).toEqual({
      mushroom: BuildingService.getWarehouseCapacity({
        code: BuildingCode.MUSHROOM_WAREHOUSE,
        level: 3,
      }),
      plastic: BuildingService.getWarehouseCapacity({
        code: BuildingCode.PLASTIC_WAREHOUSE,
        level: 2,
      }),
    })
    const compressed = cityWarehousesCapacity({
      building_levels,
      owner_storage_compression_level: 3,
    })
    expect(compressed.mushroom).toBeCloseTo(BuildingService.getWarehouseCapacity({
      code: BuildingCode.MUSHROOM_WAREHOUSE,
      level: 3,
    }) * 1.3)
    expect(compressed.plastic).toBeCloseTo(BuildingService.getWarehouseCapacity({
      code: BuildingCode.PLASTIC_WAREHOUSE,
      level: 2,
    }) * 1.3)
  })
})
