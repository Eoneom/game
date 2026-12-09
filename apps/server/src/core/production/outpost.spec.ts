import { FactionCode } from '#core/faction/constant/code'
import { OutpostService } from '#core/outpost/service'
import {
  NEUTRAL_RESOURCE_MULTIPLIER,
  NEUTRAL_WORLD_EVENT_MODIFIERS,
} from '#core/production/multipliers'
import {
  outpostEarningsPerSecond,
  outpostProductionBreakdown,
  outpostWarehousesCapacity,
  type OutpostProductionInput,
} from '#core/production/outpost'
import { TechnologyCode } from '#core/technology/constant/code'
import { TroopCode } from '#core/troop/constant/code'
import { TroopService } from '#core/troop/service'

const resource_coefficient = {
  plastic: 0.85,
  mushroom: 1.1,
  plasma: 1,
  water: 1,
}

const input = (overrides: Partial<OutpostProductionInput> = {}): OutpostProductionInput => ({
  permanent: true,
  technology_levels: {},
  faction_code: FactionCode.THE_CONFEDERATION,
  guild_water_production: 1,
  cell: { resource_coefficient },
  cultivator: {
    code: TroopCode.FARMER,
    count: 10,
  },
  salvager: {
    code: TroopCode.RECYCLER,
    count: 5,
  },
  world_event: NEUTRAL_WORLD_EVENT_MODIFIERS,
  ...overrides,
})

const STORM = {
  ...NEUTRAL_WORLD_EVENT_MODIFIERS,
  storm: true,
  codes: [ 'radioactive_storm' as const ],
}

/** Slice 072 §4.2: the outpost production formulas, moved out of `AppService` as pure functions. */
describe('outpost production', () => {
  it('the breakdown earnings are the gathered earnings outside a storm', () => {
    expect(outpostProductionBreakdown(input()).earnings_per_second).toEqual(outpostEarningsPerSecond(input()))
  })

  it('exposes cell coefficients and pre-cell rates from TroopService', () => {
    const breakdown = outpostProductionBreakdown(input())
    expect(breakdown.cell_resource_coefficient).toEqual(resource_coefficient)
    expect(breakdown.pre_cell_earnings_per_second.mushroom).toBe(TroopService.getEarningsBySecond({
      code: TroopCode.FARMER,
      count: 10,
      coefficients: NEUTRAL_RESOURCE_MULTIPLIER,
    }))
    expect(breakdown.pre_cell_earnings_per_second.plastic).toBe(TroopService.getEarningsBySecond({
      code: TroopCode.RECYCLER,
      count: 5,
      coefficients: NEUTRAL_RESOURCE_MULTIPLIER,
    }))
    expect(breakdown.earnings_per_second.mushroom).toBe(TroopService.getEarningsBySecond({
      code: TroopCode.FARMER,
      count: 10,
      coefficients: resource_coefficient,
    }))
    expect(breakdown.earnings_per_second.plastic).toBe(TroopService.getEarningsBySecond({
      code: TroopCode.RECYCLER,
      count: 5,
      coefficients: resource_coefficient,
    }))
  })

  it('returns zero earnings for temporary outposts', () => {
    const breakdown = outpostProductionBreakdown(input({ permanent: false }))
    const nothing = {
      plastic: 0,
      mushroom: 0,
      plasma: 0,
      water: 0,
    }
    expect(breakdown.earnings_per_second).toEqual(nothing)
    expect(breakdown.pre_cell_earnings_per_second).toEqual(nothing)
    expect(breakdown.cell_resource_coefficient).toEqual(resource_coefficient)
    expect(breakdown.world_events).toBeUndefined()
    expect(outpostEarningsPerSecond(input({
      permanent: false,
      world_event: STORM,
    }))).toEqual(nothing)
  })

  it('applies recycling and agronomy multipliers, and the Symbiose modifier, to troop earnings (slices 027, 036)', () => {
    const breakdown = outpostProductionBreakdown(input({
      technology_levels: {
        [TechnologyCode.ADVANCED_RECYCLING]: 3,
        [TechnologyCode.AGRONOMY]: 1,
      },
      faction_code: FactionCode.THE_SYMBIOSIS,
      cultivator: {
        code: TroopCode.SYMBIONT_GROWER,
        count: 40,
      },
      salvager: {
        code: TroopCode.DECOMPOSER,
        count: 30,
      },
    }))
    expect(breakdown.technology_production_multiplier.plastic).toBeCloseTo(1.15)
    expect(breakdown.technology_production_multiplier.mushroom).toBeCloseTo(1.05)
    expect(breakdown.faction_production_multiplier.mushroom).toBe(1.1)
    expect(breakdown.faction_production_multiplier.plastic).toBe(0.9)
    expect(breakdown.earnings_per_second.mushroom).toBe(TroopService.getEarningsBySecond({
      code: TroopCode.SYMBIONT_GROWER,
      count: 40,
      coefficients: resource_coefficient,
      technology_multiplier: 1.05,
      faction_multiplier: 1.1,
    }))
    expect(breakdown.earnings_per_second.plastic).toBe(TroopService.getEarningsBySecond({
      code: TroopCode.DECOMPOSER,
      count: 30,
      coefficients: resource_coefficient,
      technology_multiplier: 1.15,
      faction_multiplier: 0.9,
    }))
  })

  it('a storm is shown apart in the breakdown and multiplies what is gathered (slice 053)', () => {
    const stormed = input({ world_event: STORM })
    const breakdown = outpostProductionBreakdown(stormed)
    expect(breakdown.world_events).toEqual([
      {
        code: 'radioactive_storm',
        multipliers: {
          plastic: 0.7,
          mushroom: 0.7,
        },
      },
    ])
    expect(breakdown.earnings_per_second).toEqual(outpostProductionBreakdown(input()).earnings_per_second)
    expect(outpostEarningsPerSecond(stormed).mushroom).toBe(breakdown.earnings_per_second.mushroom * 0.7)
    expect(outpostEarningsPerSecond(stormed, { world_events: false })).toEqual(breakdown.earnings_per_second)
  })

  it('rain and wind multiply mushroom and plastic; the clear sky has no line; the Coupole is a city building (slice 076)', () => {
    const rain_and_wind = {
      storm: false,
      resource: {
        ...NEUTRAL_RESOURCE_MULTIPLIER,
        mushroom: 1.4,
        water: 1.2,
        plastic: 1.25,
      },
      solar: 1,
      codes: [
        'fertile_rain',
        'tailwind',
      ] as ('fertile_rain' | 'tailwind')[],
    }
    const breakdown = outpostProductionBreakdown(input({ world_event: rain_and_wind }))
    expect(breakdown.world_events).toEqual([
      {
        code: 'fertile_rain',
        multipliers: { mushroom: 1.4 },
      },
      {
        code: 'tailwind',
        multipliers: { plastic: 1.25 },
      },
    ])
    const earnings = outpostEarningsPerSecond(input({ world_event: rain_and_wind }))
    expect(earnings.mushroom).toBeCloseTo(breakdown.earnings_per_second.mushroom * 1.4, 10)
    expect(earnings.plastic).toBeCloseTo(breakdown.earnings_per_second.plastic * 1.25, 10)
    expect(outpostProductionBreakdown(input({
      world_event: {
        ...NEUTRAL_WORLD_EVENT_MODIFIERS,
        resource: {
          ...NEUTRAL_RESOURCE_MULTIPLIER,
          plasma: 1.4,
        },
        solar: 1.5,
        codes: [ 'clear_sky' ],
      },
    })).world_events).toEqual([])
  })

  it('warehouses follow « Logistique d\'avant-poste », never « Stockage compressé »', () => {
    expect(outpostWarehousesCapacity({
      [TechnologyCode.OUTPOST_LOGISTICS]: 2,
      [TechnologyCode.STORAGE_COMPRESSION]: 5,
    })).toEqual(OutpostService.getWarehousesCapacity({ logistics_level: 2 }))
    expect(outpostWarehousesCapacity({})).toEqual(OutpostService.getWarehousesCapacity({ logistics_level: 0 }))
  })
})
