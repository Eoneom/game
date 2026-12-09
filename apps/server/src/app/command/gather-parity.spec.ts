import { progressGatherAllCities } from '#command/city/progress-gather-all'
import { progressGatherAllPermanentOutposts } from '#command/outpost/progress-gather-all'
import { CityGetQuery } from '#query/city/get'
import { OutpostGetQuery } from '#query/outpost/get'
import { ProductionWorld } from '#app/test-support/production-world'
import type { WorldEventService } from '#app/service/world-event'
import { BuildingCode } from '#core/building/constant/code'
import { BuildingService } from '#core/building/service'
import type { CityEntity } from '#core/city/entity'
import { AppEvent } from '#core/events'
import { FactionCode } from '#core/faction/constant/code'
import { GuildCode } from '#core/guild/constant/code'
import { tributeCap } from '#core/occupation/service'
import { OutpostType } from '#core/outpost/constant/type'
import type { OutpostEntity } from '#core/outpost/entity'
import { OutpostService } from '#core/outpost/service'
import { TechnologyCode } from '#core/technology/constant/code'
import { TechnologyService } from '#core/technology/service'
import { TroopCode } from '#core/troop/constant/code'

const T0 = 1_800_000_000_000
const SECOND = 1000
const PULSES = [
  T0 + 60 * SECOND,
  T0 + 120 * SECOND,
  T0 + 3600 * SECOND,
]

/**
 * Slice 072 §4.3: the gathering pulse and the production reads give the same numbers before and after the bulk loader.
 * The reference below was recorded with the per-settlement path (one `cityGather` / `outpostGather` per settlement)
 * before it was replaced. Stocks are compared to the unit as the `integer` columns keep them; rates to the last bit.
 * The gathering precision fix (slice 006, 2026-12-06) changed the reference once, on purpose: the stocks after the
 * second and third pulses gain the 1–2 units the old rule dropped (the fraction of a unit left at each pulse), the
 * tributes take their share of them, and a full warehouse no longer emits an event. Rates did not change.
 */
describe('gathering parity (slice 072 §4.3)', () => {
  let world: ProductionWorld
  let world_events: WorldEventService
  const cities: Record<string, CityEntity> = {}
  const outposts: Record<string, OutpostEntity> = {}

  const at = (time: number) => {
    vi.setSystemTime(time)
  }

  const cityRead = async (name: string) => {
    const city = cities[name]
    const response = await new CityGetQuery().run({
      city_id: city.id,
      player_id: city.player_id,
    })
    return {
      earnings_per_second: response.earnings_per_second,
      pre_cell_earnings_per_second: response.pre_cell_earnings_per_second,
      cell_resource_coefficient: response.cell_resource_coefficient,
      technology_production_multiplier: response.technology_production_multiplier,
      faction_production_multiplier: response.faction_production_multiplier,
      relic_production_lines: response.relic_production_lines,
      world_events: response.world_events,
      maximum_building_levels: response.maximum_building_levels,
      building_levels_used: response.building_levels_used,
      warehouses_capacity: response.warehouses_capacity,
      warehouse_space_remaining: response.warehouse_space_remaining,
      warehouse_full_in_seconds: response.warehouse_full_in_seconds,
      energy: response.energy,
      pre_cell_energy: response.pre_cell_energy,
      neutral_photovoltaic_energy: response.neutral_photovoltaic_energy,
      cell_solar_coefficient: response.cell_solar_coefficient,
      photovoltaic_optimization_level: response.photovoltaic_optimization_level,
      energy_consumption: response.energy_consumption,
      production_energy_ratio: response.production_energy_ratio,
      resource_stock: resources(response.resource_stock),
    }
  }

  const outpostRead = async (name: string) => {
    const outpost = outposts[name]
    const response = await new OutpostGetQuery().run({
      outpost_id: outpost.id,
      player_id: outpost.player_id,
    })
    return {
      earnings_per_second: response.earnings_per_second,
      pre_cell_earnings_per_second: response.pre_cell_earnings_per_second,
      cell_resource_coefficient: response.cell_resource_coefficient,
      technology_production_multiplier: response.technology_production_multiplier,
      faction_production_multiplier: response.faction_production_multiplier,
      warehouses_capacity: response.warehouses_capacity,
      warehouse_full_in_seconds: response.warehouse_full_in_seconds,
      resource_stock: resources(response.resource_stock),
    }
  }

  const resources = (stock: { plastic: number, mushroom: number, plasma: number, water: number }) => ({
    plastic: stock.plastic,
    mushroom: stock.mushroom,
    plasma: stock.plasma,
    water: stock.water,
  })

  const stocks = () => ({
    ...Object.fromEntries(Object.entries(cities).map(([
      name,
      city,
    ]) => [
      name,
      resources(world.stockOf(city)),
    ])),
    ...Object.fromEntries(Object.entries(outposts).map(([
      name,
      outpost,
    ]) => [
      name,
      resources(world.stockOf(outpost)),
    ])),
  })

  const tributes = () => Object.fromEntries([ ...world.occupations.values() ].map(occupation => [
    [
      ...Object.entries(cities),
      ...Object.entries(outposts) 
    ].find(([
      , place 
    ]) => place.id === occupation.location_id)?.[0],
    occupation.tribute,
  ]))

  const nameOf = (place_id: unknown) => [
    ...Object.entries(cities),
    ...Object.entries(outposts) 
  ]
    .find(([
      , place 
    ]) => place.id === place_id)?.[0]

  /** Events of a pulse, by kind and place, in a stable order. */
  const drainEvents = () => {
    const lines = world.events.map(({
      event,
      payload,
    }) => {
      if (event === AppEvent.CityResourcesGathered) {
        return `${event} ${nameOf(payload.city_id)}`
      }
      if (event === AppEvent.OutpostResourcesGathered) {
        return `${event} ${nameOf(payload.outpost_id)}`
      }
      if (event === AppEvent.OccupationUpdated) {
        const occupation = payload.occupation as { location: { id: string } }
        return `${event} ${nameOf(occupation.location.id)} ${String(payload.alert)} to ${String(payload.player_id)} tribute ${JSON.stringify(payload.tribute)}`
      }
      return event
    }).sort()
    world.events.length = 0
    return lines
  }

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: [ 'Date' ] })
    at(T0)
    world = new ProductionWorld()
    const alpha = world.addPlayer({
      name: 'Alpha',
      technologies: {
        [TechnologyCode.ADVANCED_RECYCLING]: 2,
        [TechnologyCode.AGRONOMY]: 1,
        [TechnologyCode.PLASMA_CONTAINMENT]: 1,
        [TechnologyCode.PHOTOVOLTAIC_OPTIMIZATION]: 2,
        [TechnologyCode.STORAGE_COMPRESSION]: 1,
        [TechnologyCode.OUTPOST_LOGISTICS]: 1,
      },
    })
    const beta = world.addPlayer({
      name: 'Beta',
      faction_code: FactionCode.THE_SYMBIOSIS,
      guild_code: GuildCode.MERCHANTS,
      boost_steps: 2,
      technologies: {
        [TechnologyCode.AGRONOMY]: 3,
        [TechnologyCode.PHOTOVOLTAIC_OPTIMIZATION]: 1,
        [TechnologyCode.OUTPOST_LOGISTICS]: 2,
        [TechnologyCode.STORAGE_COMPRESSION]: 2,
      },
    })
    const gamma = world.addPlayer({
      name: 'Gamma',
      faction_code: FactionCode.THE_TECHNOLOGICAL_SINGULARITY,
      technologies: { [TechnologyCode.ADVANCED_RECYCLING]: 1 },
    })
    const delta = world.addPlayer({
      name: 'Delta',
      faction_code: FactionCode.THE_BASTION_ORDER,
      guild_code: GuildCode.ARMY,
    })
    const epsilon = world.addPlayer({
      name: 'Epsilon',
      faction_code: FactionCode.THE_ASH_LITURGY,
      technologies: {
        [TechnologyCode.PLASMA_CONTAINMENT]: 2,
        [TechnologyCode.OUTPOST_LOGISTICS]: 0,
      },
    })

    // Under a storm that blows out between the first and the second pulse.
    cities.stormed = world.addCity({
      player: alpha,
      name: 'Orage',
      at: {
        x: 10,
        y: 10,
      },
      buildings: {
        [BuildingCode.RECYCLING_PLANT]: 5,
        [BuildingCode.MUSHROOM_FARM]: 4,
        [BuildingCode.CENTRAL_INDUCTOR]: 3,
        [BuildingCode.WATER_PURIFIER]: 2,
        [BuildingCode.RESEARCH_LAB]: 2,
        [BuildingCode.CLONING_FACTORY]: 1,
        [BuildingCode.COMMAND_CENTER]: 1,
        [BuildingCode.SOLAR_PANEL]: 9,
        [BuildingCode.PLASTIC_WAREHOUSE]: 3,
        [BuildingCode.MUSHROOM_WAREHOUSE]: 2,
        [BuildingCode.CITY_WALL]: 2,
      },
      resource_coefficient: {
        plastic: 1.2,
        mushroom: 0.9,
        plasma: 1,
        water: 1.1,
      },
      solar_coefficient: 1.1,
      stock: {
        plastic: 1000,
        mushroom: 1000,
        plasma: 100,
        water: 100,
      },
      gathered_at: T0,
    })
    world.addStorm({
      center: {
        x: 10,
        y: 10,
      },
      radius: 3,
      starts_at: T0 - 60 * 60 * SECOND,
      ends_at: T0 + 90 * SECOND,
    })
    // Two relics: a city production passive with its drawback, and an energy consumption drawback; an improved cell;
    // a guild boosting water.
    cities.relics = world.addCity({
      player: beta,
      name: 'Reliques',
      at: {
        x: 40,
        y: 10,
      },
      buildings: {
        [BuildingCode.RECYCLING_PLANT]: 3,
        [BuildingCode.MUSHROOM_FARM]: 6,
        [BuildingCode.CENTRAL_INDUCTOR]: 4,
        [BuildingCode.WATER_PURIFIER]: 3,
        [BuildingCode.RESEARCH_LAB]: 1,
        [BuildingCode.RELIQUARY]: 1,
        [BuildingCode.SOLAR_PANEL]: 10,
        [BuildingCode.PLASTIC_WAREHOUSE]: 2,
        [BuildingCode.MUSHROOM_WAREHOUSE]: 4,
      },
      resource_coefficient: {
        plastic: 0.8,
        mushroom: 1.3,
        plasma: 1,
        water: 0.9,
      },
      solar_coefficient: 0.9,
      improvement: {
        plastic: 0.3,
        mushroom: 0,
        water: 0.2,
        solar: 0.2,
      },
      stock: {
        plastic: 5000,
        mushroom: 2000,
        plasma: 300,
        water: 50,
      },
      gathered_at: T0,
    })
    world.holdRelic('strain_heart', cities.relics)
    world.holdRelic('ostrel_prism', cities.relics)
    // Too few solar panels: production runs at a fraction of its rate.
    cities.deficit = world.addCity({
      player: gamma,
      name: 'Pénurie',
      at: {
        x: 70,
        y: 10,
      },
      buildings: {
        [BuildingCode.RECYCLING_PLANT]: 6,
        [BuildingCode.MUSHROOM_FARM]: 6,
        [BuildingCode.CENTRAL_INDUCTOR]: 5,
        [BuildingCode.WATER_PURIFIER]: 4,
        [BuildingCode.RESEARCH_LAB]: 2,
        [BuildingCode.CLONING_FACTORY]: 1,
        [BuildingCode.COMMAND_CENTER]: 1,
        [BuildingCode.SOLAR_PANEL]: 6,
        [BuildingCode.PLASTIC_WAREHOUSE]: 1,
        [BuildingCode.MUSHROOM_WAREHOUSE]: 1,
      },
      gathered_at: T0,
    })
    // Plastic 10 under its warehouse, mushroom already above it (an exchange delivery).
    const full_capacity = (code: BuildingCode.PLASTIC_WAREHOUSE | BuildingCode.MUSHROOM_WAREHOUSE) => BuildingService.getWarehouseCapacity({
      code,
      level: 0,
    }) * TechnologyService.getBonusMultiplier({
      code: TechnologyCode.STORAGE_COMPRESSION,
      level: 1,
    })
    cities.full = world.addCity({
      player: alpha,
      name: 'Pleine',
      at: {
        x: 10,
        y: 40,
      },
      buildings: {
        [BuildingCode.RECYCLING_PLANT]: 8,
        [BuildingCode.MUSHROOM_FARM]: 8,
        [BuildingCode.SOLAR_PANEL]: 12,
      },
      stock: {
        plastic: full_capacity(BuildingCode.PLASTIC_WAREHOUSE) - 10,
        mushroom: full_capacity(BuildingCode.MUSHROOM_WAREHOUSE) + 500,
      },
      gathered_at: T0,
    })
    const occupied = {
      [BuildingCode.RECYCLING_PLANT]: 4,
      [BuildingCode.MUSHROOM_FARM]: 4,
      [BuildingCode.CENTRAL_INDUCTOR]: 2,
      [BuildingCode.WATER_PURIFIER]: 2,
      [BuildingCode.SOLAR_PANEL]: 9,
      [BuildingCode.PLASTIC_WAREHOUSE]: 3,
      [BuildingCode.MUSHROOM_WAREHOUSE]: 3,
    }
    cities.light = world.addCity({
      player: gamma,
      name: 'Légère',
      at: {
        x: 100,
        y: 10,
      },
      buildings: occupied,
      stock: {
        plastic: 400,
        mushroom: 400,
      },
      gathered_at: T0,
    })
    // Held in an occupied city: suspended (slice 070).
    world.holdRelic('strain_heart', cities.light, 2)
    cities.normal = world.addCity({
      player: epsilon,
      name: 'Normale',
      at: {
        x: 130,
        y: 10,
      },
      buildings: occupied,
      stock: {
        plastic: 400,
        mushroom: 400,
      },
      gathered_at: T0,
    })
    cities.heavy = world.addCity({
      player: epsilon,
      name: 'Lourde',
      at: {
        x: 160,
        y: 10,
      },
      buildings: occupied,
      stock: {
        plastic: 400,
        mushroom: 400,
      },
      gathered_at: T0,
    })
    cities.occupier = world.addCity({
      player: delta,
      name: 'Occupant',
      at: {
        x: 190,
        y: 10,
      },
      buildings: {
        [BuildingCode.RECYCLING_PLANT]: 1,
        [BuildingCode.MUSHROOM_FARM]: 1,
        [BuildingCode.SOLAR_PANEL]: 1,
      },
      gathered_at: T0,
    })

    // Under a drifting storm (slice 071) that has moved off by the last pulse.
    outposts.drifted = world.addOutpost({
      player: alpha,
      at: {
        x: 40,
        y: 40,
      },
      troops: {
        [TroopCode.FARMER]: 30,
        [TroopCode.RECYCLER]: 20,
      },
      resource_coefficient: {
        plastic: 1.1,
        mushroom: 0.7,
        plasma: 1,
        water: 1,
      },
      stock: {
        plastic: 100,
        mushroom: 100,
      },
      gathered_at: T0,
    })
    world.addStorm({
      center: {
        x: 40,
        y: 40,
      },
      radius: 2,
      starts_at: T0 - 60 * SECOND,
      ends_at: T0 + 2 * 60 * 60 * SECOND,
      drift: {
        heading: 90,
        speed: 30,
      },
    })
    outposts.occupied_outpost = world.addOutpost({
      player: beta,
      at: {
        x: 70,
        y: 40,
      },
      troops: {
        [TroopCode.SYMBIONT_GROWER]: 25,
        [TroopCode.RECLAIMER]: 15,
      },
      gathered_at: T0,
    })
    outposts.camp = world.addOutpost({
      player: gamma,
      at: {
        x: 100,
        y: 40,
      },
      type: OutpostType.TEMPORARY,
      troops: { [TroopCode.FARMER]: 10 },
      stock: { mushroom: 7 },
      gathered_at: T0,
    })
    const outpost_capacity = OutpostService.getWarehousesCapacity({ logistics_level: 0 })
    outposts.full_outpost = world.addOutpost({
      player: epsilon,
      at: {
        x: 130,
        y: 40,
      },
      troops: { [TroopCode.HARVESTER]: 40 },
      stock: {
        plastic: outpost_capacity.plastic,
        mushroom: outpost_capacity.mushroom - 3,
      },
      gathered_at: T0,
    })

    world.occupy({
      place: cities.light,
      occupier: delta,
      policy: 'light',
      started_at: T0 - 60 * 60 * SECOND,
    })
    world.occupy({
      place: cities.normal,
      occupier: delta,
      policy: 'normal',
      tribute: {
        plastic: 12.5,
        mushroom: 3,
      },
      started_at: T0 - 60 * 60 * SECOND,
    })
    const heavy = world.occupy({
      place: cities.heavy,
      occupier: delta,
      policy: 'heavy',
      started_at: T0 - 60 * 60 * SECOND,
    })
    world.occupy({
      place: outposts.occupied_outpost,
      occupier: delta,
      policy: 'normal',
      started_at: T0 - 60 * 60 * SECOND,
    })
    world_events = world.install()

    // The heavy tribute is half a unit under its cap for every taxed resource: the first pulse fills it.
    const cap = tributeCap({
      earnings_per_second: (await cityRead('heavy')).earnings_per_second,
      policy: 'heavy',
    })
    heavy.tribute = {
      plastic: Math.max(0, cap.plastic - 0.5),
      mushroom: Math.max(0, cap.mushroom - 0.5),
      plasma: Math.max(0, cap.plasma - 0.5),
      water: Math.max(0, cap.water - 0.5),
    }
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('fixture: the storms cover the stormed city until 90 s and the drifting one leaves the outpost', () => {
    expect(PULSES.map(time => world_events.getProductionModifiers({
      x: 10,
      y: 10,
    }, time).storm ? 0.7 : 1)).toEqual([
      0.7,
      1,
      1,
    ])
    expect(PULSES.map(time => world_events.getProductionModifiers({
      x: 40,
      y: 40,
    }, time).storm ? 0.7 : 1)).toEqual([
      0.7,
      0.7,
      1,
    ])
  })

  it('city and outpost reads before the first pulse', async () => {
    at(PULSES[0])
    const reads: Record<string, unknown> = {}
    for (const name of Object.keys(cities)) {
      reads[name] = await cityRead(name)
    }
    for (const name of Object.keys(outposts)) {
      reads[name] = await outpostRead(name)
    }
    expect(reads).toMatchInlineSnapshot(`
      {
        "camp": {
          "cell_resource_coefficient": {
            "mushroom": 1,
            "plasma": 1,
            "plastic": 1,
            "water": 1,
          },
          "earnings_per_second": {
            "mushroom": 0,
            "plasma": 0,
            "plastic": 0,
            "water": 0,
          },
          "faction_production_multiplier": {
            "mushroom": 1,
            "plasma": 1,
            "plastic": 1,
            "water": 1,
          },
          "pre_cell_earnings_per_second": {
            "mushroom": 0,
            "plasma": 0,
            "plastic": 0,
            "water": 0,
          },
          "resource_stock": {
            "mushroom": 7,
            "plasma": 0,
            "plastic": 0,
            "water": 0,
          },
          "technology_production_multiplier": {
            "mushroom": 1,
            "plasma": 1,
            "plastic": 1,
            "water": 1,
          },
          "warehouse_full_in_seconds": {
            "mushroom": 0,
            "plastic": 0,
          },
          "warehouses_capacity": {
            "mushroom": 1500,
            "plastic": 2000,
            "water": 0,
          },
        },
        "deficit": {
          "building_levels_used": 33,
          "cell_resource_coefficient": {
            "mushroom": 1,
            "plasma": 1,
            "plastic": 1,
            "water": 1,
          },
          "cell_solar_coefficient": 1,
          "earnings_per_second": {
            "mushroom": 4.92,
            "plasma": 0.11,
            "plastic": 5.01,
            "water": 0.05,
          },
          "energy": 608,
          "energy_consumption": 815,
          "faction_production_multiplier": {
            "mushroom": 1,
            "plasma": 1,
            "plastic": 1,
            "water": 1,
          },
          "maximum_building_levels": 150,
          "neutral_photovoltaic_energy": 608,
          "photovoltaic_optimization_level": 0,
          "pre_cell_earnings_per_second": {
            "mushroom": 7.46,
            "plasma": 0.17,
            "plastic": 7.24,
            "water": 0.08,
          },
          "pre_cell_energy": 608,
          "production_energy_ratio": 0.6589785831960461,
          "relic_production_lines": [],
          "resource_stock": {
            "mushroom": 295,
            "plasma": 6,
            "plastic": 300,
            "water": 3,
          },
          "technology_production_multiplier": {
            "mushroom": 1,
            "plasma": 1,
            "plastic": 1.05,
            "water": 1,
          },
          "warehouse_full_in_seconds": {
            "mushroom": 1159.5528455284552,
            "plastic": 1536.926147704591,
          },
          "warehouse_space_remaining": {
            "mushroom": 5705,
            "plastic": 7700,
          },
          "warehouses_capacity": {
            "mushroom": 6000,
            "plastic": 8000,
          },
          "world_events": [],
        },
        "drifted": {
          "cell_resource_coefficient": {
            "mushroom": 0.7,
            "plasma": 1,
            "plastic": 1.1,
            "water": 1,
          },
          "earnings_per_second": {
            "mushroom": 4.41,
            "plasma": 0,
            "plastic": 5.81,
            "water": 0,
          },
          "faction_production_multiplier": {
            "mushroom": 1,
            "plasma": 1,
            "plastic": 1,
            "water": 1,
          },
          "pre_cell_earnings_per_second": {
            "mushroom": 6,
            "plasma": 0,
            "plastic": 4.8,
            "water": 0,
          },
          "resource_stock": {
            "mushroom": 364,
            "plasma": 0,
            "plastic": 448,
            "water": 0,
          },
          "technology_production_multiplier": {
            "mushroom": 1.05,
            "plasma": 1.05,
            "plastic": 1.1,
            "water": 1,
          },
          "warehouse_full_in_seconds": {
            "mushroom": 393.6507936507936,
            "plastic": 404.81927710843377,
          },
          "warehouses_capacity": {
            "mushroom": 2100,
            "plastic": 2800,
            "water": 0,
          },
        },
        "full": {
          "building_levels_used": 28,
          "cell_resource_coefficient": {
            "mushroom": 1,
            "plasma": 1,
            "plastic": 1,
            "water": 1,
          },
          "cell_solar_coefficient": 1,
          "earnings_per_second": {
            "mushroom": 11.29,
            "plasma": 0,
            "plastic": 10.54,
            "water": 0,
          },
          "energy": 9151,
          "energy_consumption": 125,
          "faction_production_multiplier": {
            "mushroom": 1,
            "plasma": 1,
            "plastic": 1,
            "water": 1,
          },
          "maximum_building_levels": 150,
          "neutral_photovoltaic_energy": 6920,
          "photovoltaic_optimization_level": 2,
          "pre_cell_earnings_per_second": {
            "mushroom": 10.75,
            "plasma": 0,
            "plastic": 9.58,
            "water": 0,
          },
          "pre_cell_energy": 9151,
          "production_energy_ratio": 1,
          "relic_production_lines": [],
          "resource_stock": {
            "mushroom": 3800,
            "plasma": 0,
            "plastic": 4400,
            "water": 0,
          },
          "technology_production_multiplier": {
            "mushroom": 1.05,
            "plasma": 1.05,
            "plastic": 1.1,
            "water": 1,
          },
          "warehouse_full_in_seconds": {
            "mushroom": 0,
            "plastic": 0,
          },
          "warehouse_space_remaining": {
            "mushroom": 0,
            "plastic": 0,
          },
          "warehouses_capacity": {
            "mushroom": 3300.0000000000005,
            "plastic": 4400,
          },
          "world_events": [],
        },
        "full_outpost": {
          "cell_resource_coefficient": {
            "mushroom": 1,
            "plasma": 1,
            "plastic": 1,
            "water": 1,
          },
          "earnings_per_second": {
            "mushroom": 8,
            "plasma": 0,
            "plastic": 0,
            "water": 0,
          },
          "faction_production_multiplier": {
            "mushroom": 1,
            "plasma": 1,
            "plastic": 1,
            "water": 1,
          },
          "pre_cell_earnings_per_second": {
            "mushroom": 8,
            "plasma": 0,
            "plastic": 0,
            "water": 0,
          },
          "resource_stock": {
            "mushroom": 1500,
            "plasma": 0,
            "plastic": 2000,
            "water": 0,
          },
          "technology_production_multiplier": {
            "mushroom": 1,
            "plasma": 1.1,
            "plastic": 1,
            "water": 1,
          },
          "warehouse_full_in_seconds": {
            "mushroom": 0,
            "plastic": 0,
          },
          "warehouses_capacity": {
            "mushroom": 1500,
            "plastic": 2000,
            "water": 0,
          },
        },
        "heavy": {
          "building_levels_used": 27,
          "cell_resource_coefficient": {
            "mushroom": 1,
            "plasma": 1,
            "plastic": 1,
            "water": 1,
          },
          "cell_solar_coefficient": 1,
          "earnings_per_second": {
            "mushroom": 5.18,
            "plasma": 0.13,
            "plastic": 5.48,
            "water": 0.06,
          },
          "energy": 2050,
          "energy_consumption": 340,
          "faction_production_multiplier": {
            "mushroom": 1,
            "plasma": 1,
            "plastic": 1,
            "water": 1,
          },
          "maximum_building_levels": 150,
          "neutral_photovoltaic_energy": 2050,
          "photovoltaic_optimization_level": 0,
          "pre_cell_earnings_per_second": {
            "mushroom": 5.18,
            "plasma": 0.12,
            "plastic": 5.48,
            "water": 0.06,
          },
          "pre_cell_energy": 2050,
          "production_energy_ratio": 1,
          "relic_production_lines": [],
          "resource_stock": {
            "mushroom": 710,
            "plasma": 7,
            "plastic": 728,
            "water": 3,
          },
          "technology_production_multiplier": {
            "mushroom": 1,
            "plasma": 1.1,
            "plastic": 1,
            "water": 1,
          },
          "warehouse_full_in_seconds": {
            "mushroom": 4496.138996138996,
            "plastic": 5706.569343065693,
          },
          "warehouse_space_remaining": {
            "mushroom": 23290,
            "plastic": 31272,
          },
          "warehouses_capacity": {
            "mushroom": 24000,
            "plastic": 32000,
          },
          "world_events": [],
        },
        "light": {
          "building_levels_used": 27,
          "cell_resource_coefficient": {
            "mushroom": 1,
            "plasma": 1,
            "plastic": 1,
            "water": 1,
          },
          "cell_solar_coefficient": 1,
          "earnings_per_second": {
            "mushroom": 5.18,
            "plasma": 0.12,
            "plastic": 5.75,
            "water": 0.06,
          },
          "energy": 2050,
          "energy_consumption": 340,
          "faction_production_multiplier": {
            "mushroom": 1,
            "plasma": 1,
            "plastic": 1,
            "water": 1,
          },
          "maximum_building_levels": 150,
          "neutral_photovoltaic_energy": 2050,
          "photovoltaic_optimization_level": 0,
          "pre_cell_earnings_per_second": {
            "mushroom": 5.18,
            "plasma": 0.12,
            "plastic": 5.48,
            "water": 0.06,
          },
          "pre_cell_energy": 2050,
          "production_energy_ratio": 1,
          "relic_production_lines": [],
          "resource_stock": {
            "mushroom": 710,
            "plasma": 7,
            "plastic": 745,
            "water": 3,
          },
          "technology_production_multiplier": {
            "mushroom": 1,
            "plasma": 1,
            "plastic": 1.05,
            "water": 1,
          },
          "warehouse_full_in_seconds": {
            "mushroom": 4496.138996138996,
            "plastic": 5435.652173913043,
          },
          "warehouse_space_remaining": {
            "mushroom": 23290,
            "plastic": 31255,
          },
          "warehouses_capacity": {
            "mushroom": 24000,
            "plastic": 32000,
          },
          "world_events": [],
        },
        "normal": {
          "building_levels_used": 27,
          "cell_resource_coefficient": {
            "mushroom": 1,
            "plasma": 1,
            "plastic": 1,
            "water": 1,
          },
          "cell_solar_coefficient": 1,
          "earnings_per_second": {
            "mushroom": 5.18,
            "plasma": 0.13,
            "plastic": 5.48,
            "water": 0.06,
          },
          "energy": 2050,
          "energy_consumption": 340,
          "faction_production_multiplier": {
            "mushroom": 1,
            "plasma": 1,
            "plastic": 1,
            "water": 1,
          },
          "maximum_building_levels": 150,
          "neutral_photovoltaic_energy": 2050,
          "photovoltaic_optimization_level": 0,
          "pre_cell_earnings_per_second": {
            "mushroom": 5.18,
            "plasma": 0.12,
            "plastic": 5.48,
            "water": 0.06,
          },
          "pre_cell_energy": 2050,
          "production_energy_ratio": 1,
          "relic_production_lines": [],
          "resource_stock": {
            "mushroom": 710,
            "plasma": 7,
            "plastic": 728,
            "water": 3,
          },
          "technology_production_multiplier": {
            "mushroom": 1,
            "plasma": 1.1,
            "plastic": 1,
            "water": 1,
          },
          "warehouse_full_in_seconds": {
            "mushroom": 4496.138996138996,
            "plastic": 5706.569343065693,
          },
          "warehouse_space_remaining": {
            "mushroom": 23290,
            "plastic": 31272,
          },
          "warehouses_capacity": {
            "mushroom": 24000,
            "plastic": 32000,
          },
          "world_events": [],
        },
        "occupied_outpost": {
          "cell_resource_coefficient": {
            "mushroom": 1,
            "plasma": 1,
            "plastic": 1,
            "water": 1,
          },
          "earnings_per_second": {
            "mushroom": 6.32,
            "plasma": 0,
            "plastic": 3.24,
            "water": 0,
          },
          "faction_production_multiplier": {
            "mushroom": 1.1,
            "plasma": 1,
            "plastic": 0.9,
            "water": 1.2,
          },
          "pre_cell_earnings_per_second": {
            "mushroom": 5,
            "plasma": 0,
            "plastic": 3.6,
            "water": 0,
          },
          "resource_stock": {
            "mushroom": 379,
            "plasma": 0,
            "plastic": 194,
            "water": 0,
          },
          "technology_production_multiplier": {
            "mushroom": 1.15,
            "plasma": 1,
            "plastic": 1,
            "water": 1,
          },
          "warehouse_full_in_seconds": {
            "mushroom": 405.2215189873417,
            "plastic": 1149.9999999999998,
          },
          "warehouses_capacity": {
            "mushroom": 2939.9999999999995,
            "plastic": 3919.9999999999995,
            "water": 0,
          },
        },
        "occupier": {
          "building_levels_used": 3,
          "cell_resource_coefficient": {
            "mushroom": 1,
            "plasma": 1,
            "plastic": 1,
            "water": 1,
          },
          "cell_solar_coefficient": 1,
          "earnings_per_second": {
            "mushroom": 3,
            "plasma": 0,
            "plastic": 3.6,
            "water": 0,
          },
          "energy": 80,
          "energy_consumption": 40,
          "faction_production_multiplier": {
            "mushroom": 1,
            "plasma": 1,
            "plastic": 1,
            "water": 1,
          },
          "maximum_building_levels": 150,
          "neutral_photovoltaic_energy": 80,
          "photovoltaic_optimization_level": 0,
          "pre_cell_earnings_per_second": {
            "mushroom": 3,
            "plasma": 0,
            "plastic": 3.6,
            "water": 0,
          },
          "pre_cell_energy": 80,
          "production_energy_ratio": 1,
          "relic_production_lines": [],
          "resource_stock": {
            "mushroom": 180,
            "plasma": 0,
            "plastic": 216,
            "water": 0,
          },
          "technology_production_multiplier": {
            "mushroom": 1,
            "plasma": 1,
            "plastic": 1,
            "water": 1,
          },
          "warehouse_full_in_seconds": {
            "mushroom": 940,
            "plastic": 1051.111111111111,
          },
          "warehouse_space_remaining": {
            "mushroom": 2820,
            "plastic": 3784,
          },
          "warehouses_capacity": {
            "mushroom": 3000,
            "plastic": 4000,
          },
          "world_events": [],
        },
        "relics": {
          "building_levels_used": 34,
          "cell_resource_coefficient": {
            "mushroom": 1.3,
            "plasma": 1,
            "plastic": 1.1,
            "water": 1.1,
          },
          "cell_solar_coefficient": 1.1,
          "earnings_per_second": {
            "mushroom": 14.72,
            "plasma": 0.19,
            "plastic": 4.24,
            "water": 0.08,
          },
          "energy": 3890,
          "energy_consumption": 650.1,
          "faction_production_multiplier": {
            "mushroom": 1.1,
            "plasma": 1,
            "plastic": 0.9,
            "water": 1.2,
          },
          "maximum_building_levels": 150,
          "neutral_photovoltaic_energy": 3075,
          "photovoltaic_optimization_level": 1,
          "pre_cell_earnings_per_second": {
            "mushroom": 7.46,
            "plasma": 0.15,
            "plastic": 4.76,
            "water": 0.07,
          },
          "pre_cell_energy": 3537,
          "production_energy_ratio": 1,
          "relic_production_lines": [
            {
              "multiplier": 1.2,
              "power_id": "heart.pulse",
              "relic_code": "strain_heart",
              "resource": "mushroom",
              "revealed": true,
            },
            {
              "multiplier": 0.9,
              "power_id": "heart.pulse",
              "relic_code": "strain_heart",
              "resource": "plastic",
              "revealed": true,
            },
            {
              "multiplier": 1.25,
              "power_id": "prism.focus",
              "relic_code": "ostrel_prism",
              "resource": "plasma",
              "revealed": true,
            },
          ],
          "resource_stock": {
            "mushroom": 2883,
            "plasma": 311,
            "plastic": 5254,
            "water": 54,
          },
          "technology_production_multiplier": {
            "mushroom": 1.15,
            "plasma": 1,
            "plastic": 1,
            "water": 1,
          },
          "warehouse_full_in_seconds": {
            "mushroom": 3717.1875,
            "plastic": 3289.1509433962265,
          },
          "warehouse_space_remaining": {
            "mushroom": 54717,
            "plastic": 13946,
          },
          "warehouses_capacity": {
            "mushroom": 57600,
            "plastic": 19200,
          },
          "world_events": [],
        },
        "stormed": {
          "building_levels_used": 32,
          "cell_resource_coefficient": {
            "mushroom": 0.9,
            "plasma": 1,
            "plastic": 1.2,
            "water": 1.1,
          },
          "cell_solar_coefficient": 1.1,
          "earnings_per_second": {
            "mushroom": 3.43,
            "plasma": 0.1,
            "plastic": 5.82,
            "water": 0.04,
          },
          "energy": 2983,
          "energy_consumption": 609,
          "faction_production_multiplier": {
            "mushroom": 1,
            "plasma": 1,
            "plastic": 1,
            "water": 1,
          },
          "maximum_building_levels": 150,
          "neutral_photovoltaic_energy": 2050,
          "photovoltaic_optimization_level": 2,
          "pre_cell_earnings_per_second": {
            "mushroom": 5.18,
            "plasma": 0.13,
            "plastic": 6.3,
            "water": 0.06,
          },
          "pre_cell_energy": 2712,
          "production_energy_ratio": 1,
          "relic_production_lines": [],
          "resource_stock": {
            "mushroom": 1205,
            "plasma": 106,
            "plastic": 1349,
            "water": 102,
          },
          "technology_production_multiplier": {
            "mushroom": 1.05,
            "plasma": 1.05,
            "plastic": 1.1,
            "water": 1,
          },
          "warehouse_full_in_seconds": {
            "mushroom": 3497.0845481049564,
            "plastic": 5816.323024054983,
          },
          "warehouse_space_remaining": {
            "mushroom": 11995.000000000002,
            "plastic": 33851,
          },
          "warehouses_capacity": {
            "mushroom": 13200.000000000002,
            "plastic": 35200,
          },
          "world_events": [
            {
              "code": "radioactive_storm",
              "dome_level": 0,
              "multipliers": {
                "mushroom": 0.7,
                "plasma": 0.7,
                "plastic": 0.7,
                "water": 0.7,
              },
            },
          ],
        },
      }
    `)
  })

  it('stocks, tribute and events after each pulse', async () => {
    const steps: unknown[] = []
    for (const time of PULSES) {
      at(time)
      await progressGatherAllCities()
      await progressGatherAllPermanentOutposts()
      steps.push({
        at: time - T0,
        stocks: stocks(),
        tributes: tributes(),
        events: drainEvents(),
      })
    }
    expect(steps).toMatchInlineSnapshot(`
      [
        {
          "at": 60000,
          "events": [
            "city:resources-gathered deficit",
            "city:resources-gathered full",
            "city:resources-gathered heavy",
            "city:resources-gathered light",
            "city:resources-gathered normal",
            "city:resources-gathered occupier",
            "city:resources-gathered relics",
            "city:resources-gathered stormed",
            "occupation:updated heavy tribute_full to player-4 tribute {"plastic":189388.80000000002,"mushroom":179020.80000000002,"plasma":4492.8,"water":2073.6}",
            "outpost:resources-gathered drifted",
            "outpost:resources-gathered full_outpost",
            "outpost:resources-gathered occupied_outpost",
          ],
          "stocks": {
            "camp": {
              "mushroom": 7,
              "plasma": 0,
              "plastic": 0,
              "water": 0,
            },
            "deficit": {
              "mushroom": 295,
              "plasma": 6,
              "plastic": 300,
              "water": 3,
            },
            "drifted": {
              "mushroom": 285,
              "plasma": 0,
              "plastic": 345,
              "water": 0,
            },
            "full": {
              "mushroom": 3800,
              "plasma": 0,
              "plastic": 4400,
              "water": 0,
            },
            "full_outpost": {
              "mushroom": 1500,
              "plasma": 0,
              "plastic": 2000,
              "water": 0,
            },
            "heavy": {
              "mushroom": 710,
              "plasma": 7,
              "plastic": 728,
              "water": 3,
            },
            "light": {
              "mushroom": 664,
              "plasma": 6,
              "plastic": 693,
              "water": 3,
            },
            "normal": {
              "mushroom": 633,
              "plasma": 5,
              "plastic": 646,
              "water": 2,
            },
            "occupied_outpost": {
              "mushroom": 284,
              "plasma": 0,
              "plastic": 146,
              "water": 0,
            },
            "occupier": {
              "mushroom": 180,
              "plasma": 0,
              "plastic": 216,
              "water": 0,
            },
            "relics": {
              "mushroom": 2883,
              "plasma": 311,
              "plastic": 5254,
              "water": 54,
            },
            "stormed": {
              "mushroom": 1205,
              "plasma": 106,
              "plastic": 1349,
              "water": 102,
            },
          },
          "tributes": {
            "heavy": {
              "mushroom": 179020.80000000002,
              "plasma": 4492.8,
              "plastic": 189388.80000000002,
              "water": 2073.6,
            },
            "light": {
              "mushroom": 46.5,
              "plasma": 1.05,
              "plastic": 51.75,
              "water": 0.44999999999999996,
            },
            "normal": {
              "mushroom": 80.5,
              "plasma": 1.75,
              "plastic": 94.5,
              "water": 0.75,
            },
            "occupied_outpost": {
              "mushroom": 94.75,
              "plasma": 0,
              "plastic": 48.5,
              "water": 0,
            },
          },
        },
        {
          "at": 120000,
          "events": [
            "city:resources-gathered deficit",
            "city:resources-gathered heavy",
            "city:resources-gathered light",
            "city:resources-gathered normal",
            "city:resources-gathered occupier",
            "city:resources-gathered relics",
            "city:resources-gathered stormed",
            "outpost:resources-gathered drifted",
            "outpost:resources-gathered occupied_outpost",
          ],
          "stocks": {
            "camp": {
              "mushroom": 7,
              "plasma": 0,
              "plastic": 0,
              "water": 0,
            },
            "deficit": {
              "mushroom": 590,
              "plasma": 13,
              "plastic": 601,
              "water": 6,
            },
            "drifted": {
              "mushroom": 470,
              "plasma": 0,
              "plastic": 589,
              "water": 0,
            },
            "full": {
              "mushroom": 3800,
              "plasma": 0,
              "plastic": 4400,
              "water": 0,
            },
            "full_outpost": {
              "mushroom": 1500,
              "plasma": 0,
              "plastic": 2000,
              "water": 0,
            },
            "heavy": {
              "mushroom": 1021,
              "plasma": 15,
              "plastic": 1057,
              "water": 7,
            },
            "light": {
              "mushroom": 928,
              "plasma": 12,
              "plastic": 986,
              "water": 6,
            },
            "normal": {
              "mushroom": 866,
              "plasma": 11,
              "plastic": 893,
              "water": 5,
            },
            "occupied_outpost": {
              "mushroom": 568,
              "plasma": 0,
              "plastic": 292,
              "water": 0,
            },
            "occupier": {
              "mushroom": 360,
              "plasma": 0,
              "plastic": 432,
              "water": 0,
            },
            "relics": {
              "mushroom": 3766,
              "plasma": 322,
              "plastic": 5508,
              "water": 59,
            },
            "stormed": {
              "mushroom": 1499,
              "plasma": 114,
              "plastic": 1848,
              "water": 106,
            },
          },
          "tributes": {
            "heavy": {
              "mushroom": 179020.80000000002,
              "plasma": 4492.8,
              "plastic": 189388.80000000002,
              "water": 2073.6,
            },
            "light": {
              "mushroom": 93.15,
              "plasma": 2.1,
              "plastic": 103.5,
              "water": 1.0499999999999998,
            },
            "normal": {
              "mushroom": 158.25,
              "plasma": 3.75,
              "plastic": 176.75,
              "water": 1.75,
            },
            "occupied_outpost": {
              "mushroom": 189.5,
              "plasma": 0,
              "plastic": 97,
              "water": 0,
            },
          },
        },
        {
          "at": 3600000,
          "events": [
            "city:resources-gathered deficit",
            "city:resources-gathered heavy",
            "city:resources-gathered light",
            "city:resources-gathered normal",
            "city:resources-gathered occupier",
            "city:resources-gathered relics",
            "city:resources-gathered stormed",
            "outpost:resources-gathered drifted",
            "outpost:resources-gathered occupied_outpost",
          ],
          "stocks": {
            "camp": {
              "mushroom": 7,
              "plasma": 0,
              "plastic": 0,
              "water": 0,
            },
            "deficit": {
              "mushroom": 6000,
              "plasma": 396,
              "plastic": 8000,
              "water": 180,
            },
            "drifted": {
              "mushroom": 2100,
              "plasma": 0,
              "plastic": 2800,
              "water": 0,
            },
            "full": {
              "mushroom": 3800,
              "plasma": 0,
              "plastic": 4400,
              "water": 0,
            },
            "full_outpost": {
              "mushroom": 1500,
              "plasma": 0,
              "plastic": 2000,
              "water": 0,
            },
            "heavy": {
              "mushroom": 19048,
              "plasma": 468,
              "plastic": 20128,
              "water": 216,
            },
            "light": {
              "mushroom": 16251,
              "plasma": 367,
              "plastic": 17995,
              "water": 184,
            },
            "normal": {
              "mushroom": 14386,
              "plasma": 351,
              "plastic": 15196,
              "water": 162,
            },
            "occupied_outpost": {
              "mushroom": 2346,
              "plasma": 0,
              "plastic": 3012,
              "water": 0,
            },
            "occupier": {
              "mushroom": 3000,
              "plasma": 0,
              "plastic": 4000,
              "water": 0,
            },
            "relics": {
              "mushroom": 54992,
              "plasma": 984,
              "plastic": 19200,
              "water": 338,
            },
            "stormed": {
              "mushroom": 13200,
              "plasma": 602,
              "plastic": 30802,
              "water": 315,
            },
          },
          "tributes": {
            "heavy": {
              "mushroom": 179020.80000000002,
              "plasma": 4492.8,
              "plastic": 189388.80000000002,
              "water": 2073.6,
            },
            "light": {
              "mushroom": 2797.2,
              "plasma": 64.8,
              "plastic": 3105,
              "water": 32.4,
            },
            "normal": {
              "mushroom": 4665,
              "plasma": 117,
              "plastic": 4944.5,
              "water": 54,
            },
            "occupied_outpost": {
              "mushroom": 782.25,
              "plasma": 0,
              "plastic": 1003.75,
              "water": 0,
            },
          },
        },
      ]
    `)
  })

  it('city and outpost reads after the last pulse', async () => {
    for (const time of PULSES) {
      at(time)
      await progressGatherAllCities()
      await progressGatherAllPermanentOutposts()
    }
    const reads: Record<string, unknown> = {}
    for (const name of Object.keys(cities)) {
      reads[name] = await cityRead(name)
    }
    for (const name of Object.keys(outposts)) {
      reads[name] = await outpostRead(name)
    }
    expect(reads).toMatchInlineSnapshot(`
      {
        "camp": {
          "cell_resource_coefficient": {
            "mushroom": 1,
            "plasma": 1,
            "plastic": 1,
            "water": 1,
          },
          "earnings_per_second": {
            "mushroom": 0,
            "plasma": 0,
            "plastic": 0,
            "water": 0,
          },
          "faction_production_multiplier": {
            "mushroom": 1,
            "plasma": 1,
            "plastic": 1,
            "water": 1,
          },
          "pre_cell_earnings_per_second": {
            "mushroom": 0,
            "plasma": 0,
            "plastic": 0,
            "water": 0,
          },
          "resource_stock": {
            "mushroom": 7,
            "plasma": 0,
            "plastic": 0,
            "water": 0,
          },
          "technology_production_multiplier": {
            "mushroom": 1,
            "plasma": 1,
            "plastic": 1,
            "water": 1,
          },
          "warehouse_full_in_seconds": {
            "mushroom": 0,
            "plastic": 0,
          },
          "warehouses_capacity": {
            "mushroom": 1500,
            "plastic": 2000,
            "water": 0,
          },
        },
        "deficit": {
          "building_levels_used": 33,
          "cell_resource_coefficient": {
            "mushroom": 1,
            "plasma": 1,
            "plastic": 1,
            "water": 1,
          },
          "cell_solar_coefficient": 1,
          "earnings_per_second": {
            "mushroom": 4.92,
            "plasma": 0.11,
            "plastic": 5.01,
            "water": 0.05,
          },
          "energy": 608,
          "energy_consumption": 815,
          "faction_production_multiplier": {
            "mushroom": 1,
            "plasma": 1,
            "plastic": 1,
            "water": 1,
          },
          "maximum_building_levels": 150,
          "neutral_photovoltaic_energy": 608,
          "photovoltaic_optimization_level": 0,
          "pre_cell_earnings_per_second": {
            "mushroom": 7.46,
            "plasma": 0.17,
            "plastic": 7.24,
            "water": 0.08,
          },
          "pre_cell_energy": 608,
          "production_energy_ratio": 0.6589785831960461,
          "relic_production_lines": [],
          "resource_stock": {
            "mushroom": 6000,
            "plasma": 396,
            "plastic": 8000,
            "water": 180,
          },
          "technology_production_multiplier": {
            "mushroom": 1,
            "plasma": 1,
            "plastic": 1.05,
            "water": 1,
          },
          "warehouse_full_in_seconds": {
            "mushroom": 0,
            "plastic": 0,
          },
          "warehouse_space_remaining": {
            "mushroom": 0,
            "plastic": 0,
          },
          "warehouses_capacity": {
            "mushroom": 6000,
            "plastic": 8000,
          },
          "world_events": [],
        },
        "drifted": {
          "cell_resource_coefficient": {
            "mushroom": 0.7,
            "plasma": 1,
            "plastic": 1.1,
            "water": 1,
          },
          "earnings_per_second": {
            "mushroom": 4.41,
            "plasma": 0,
            "plastic": 5.81,
            "water": 0,
          },
          "faction_production_multiplier": {
            "mushroom": 1,
            "plasma": 1,
            "plastic": 1,
            "water": 1,
          },
          "pre_cell_earnings_per_second": {
            "mushroom": 6,
            "plasma": 0,
            "plastic": 4.8,
            "water": 0,
          },
          "resource_stock": {
            "mushroom": 2100,
            "plasma": 0,
            "plastic": 2800,
            "water": 0,
          },
          "technology_production_multiplier": {
            "mushroom": 1.05,
            "plasma": 1.05,
            "plastic": 1.1,
            "water": 1,
          },
          "warehouse_full_in_seconds": {
            "mushroom": 0,
            "plastic": 0,
          },
          "warehouses_capacity": {
            "mushroom": 2100,
            "plastic": 2800,
            "water": 0,
          },
        },
        "full": {
          "building_levels_used": 28,
          "cell_resource_coefficient": {
            "mushroom": 1,
            "plasma": 1,
            "plastic": 1,
            "water": 1,
          },
          "cell_solar_coefficient": 1,
          "earnings_per_second": {
            "mushroom": 11.29,
            "plasma": 0,
            "plastic": 10.54,
            "water": 0,
          },
          "energy": 9151,
          "energy_consumption": 125,
          "faction_production_multiplier": {
            "mushroom": 1,
            "plasma": 1,
            "plastic": 1,
            "water": 1,
          },
          "maximum_building_levels": 150,
          "neutral_photovoltaic_energy": 6920,
          "photovoltaic_optimization_level": 2,
          "pre_cell_earnings_per_second": {
            "mushroom": 10.75,
            "plasma": 0,
            "plastic": 9.58,
            "water": 0,
          },
          "pre_cell_energy": 9151,
          "production_energy_ratio": 1,
          "relic_production_lines": [],
          "resource_stock": {
            "mushroom": 3800,
            "plasma": 0,
            "plastic": 4400,
            "water": 0,
          },
          "technology_production_multiplier": {
            "mushroom": 1.05,
            "plasma": 1.05,
            "plastic": 1.1,
            "water": 1,
          },
          "warehouse_full_in_seconds": {
            "mushroom": 0,
            "plastic": 0,
          },
          "warehouse_space_remaining": {
            "mushroom": 0,
            "plastic": 0,
          },
          "warehouses_capacity": {
            "mushroom": 3300.0000000000005,
            "plastic": 4400,
          },
          "world_events": [],
        },
        "full_outpost": {
          "cell_resource_coefficient": {
            "mushroom": 1,
            "plasma": 1,
            "plastic": 1,
            "water": 1,
          },
          "earnings_per_second": {
            "mushroom": 8,
            "plasma": 0,
            "plastic": 0,
            "water": 0,
          },
          "faction_production_multiplier": {
            "mushroom": 1,
            "plasma": 1,
            "plastic": 1,
            "water": 1,
          },
          "pre_cell_earnings_per_second": {
            "mushroom": 8,
            "plasma": 0,
            "plastic": 0,
            "water": 0,
          },
          "resource_stock": {
            "mushroom": 1500,
            "plasma": 0,
            "plastic": 2000,
            "water": 0,
          },
          "technology_production_multiplier": {
            "mushroom": 1,
            "plasma": 1.1,
            "plastic": 1,
            "water": 1,
          },
          "warehouse_full_in_seconds": {
            "mushroom": 0,
            "plastic": 0,
          },
          "warehouses_capacity": {
            "mushroom": 1500,
            "plastic": 2000,
            "water": 0,
          },
        },
        "heavy": {
          "building_levels_used": 27,
          "cell_resource_coefficient": {
            "mushroom": 1,
            "plasma": 1,
            "plastic": 1,
            "water": 1,
          },
          "cell_solar_coefficient": 1,
          "earnings_per_second": {
            "mushroom": 5.18,
            "plasma": 0.13,
            "plastic": 5.48,
            "water": 0.06,
          },
          "energy": 2050,
          "energy_consumption": 340,
          "faction_production_multiplier": {
            "mushroom": 1,
            "plasma": 1,
            "plastic": 1,
            "water": 1,
          },
          "maximum_building_levels": 150,
          "neutral_photovoltaic_energy": 2050,
          "photovoltaic_optimization_level": 0,
          "pre_cell_earnings_per_second": {
            "mushroom": 5.18,
            "plasma": 0.12,
            "plastic": 5.48,
            "water": 0.06,
          },
          "pre_cell_energy": 2050,
          "production_energy_ratio": 1,
          "relic_production_lines": [],
          "resource_stock": {
            "mushroom": 19048,
            "plasma": 468,
            "plastic": 20128,
            "water": 216,
          },
          "technology_production_multiplier": {
            "mushroom": 1,
            "plasma": 1.1,
            "plastic": 1,
            "water": 1,
          },
          "warehouse_full_in_seconds": {
            "mushroom": 955.984555984556,
            "plastic": 2166.423357664233,
          },
          "warehouse_space_remaining": {
            "mushroom": 4952,
            "plastic": 11872,
          },
          "warehouses_capacity": {
            "mushroom": 24000,
            "plastic": 32000,
          },
          "world_events": [],
        },
        "light": {
          "building_levels_used": 27,
          "cell_resource_coefficient": {
            "mushroom": 1,
            "plasma": 1,
            "plastic": 1,
            "water": 1,
          },
          "cell_solar_coefficient": 1,
          "earnings_per_second": {
            "mushroom": 5.18,
            "plasma": 0.12,
            "plastic": 5.75,
            "water": 0.06,
          },
          "energy": 2050,
          "energy_consumption": 340,
          "faction_production_multiplier": {
            "mushroom": 1,
            "plasma": 1,
            "plastic": 1,
            "water": 1,
          },
          "maximum_building_levels": 150,
          "neutral_photovoltaic_energy": 2050,
          "photovoltaic_optimization_level": 0,
          "pre_cell_earnings_per_second": {
            "mushroom": 5.18,
            "plasma": 0.12,
            "plastic": 5.48,
            "water": 0.06,
          },
          "pre_cell_energy": 2050,
          "production_energy_ratio": 1,
          "relic_production_lines": [],
          "resource_stock": {
            "mushroom": 16251,
            "plasma": 367,
            "plastic": 17995,
            "water": 184,
          },
          "technology_production_multiplier": {
            "mushroom": 1,
            "plasma": 1,
            "plastic": 1.05,
            "water": 1,
          },
          "warehouse_full_in_seconds": {
            "mushroom": 1495.945945945946,
            "plastic": 2435.6521739130435,
          },
          "warehouse_space_remaining": {
            "mushroom": 7749,
            "plastic": 14005,
          },
          "warehouses_capacity": {
            "mushroom": 24000,
            "plastic": 32000,
          },
          "world_events": [],
        },
        "normal": {
          "building_levels_used": 27,
          "cell_resource_coefficient": {
            "mushroom": 1,
            "plasma": 1,
            "plastic": 1,
            "water": 1,
          },
          "cell_solar_coefficient": 1,
          "earnings_per_second": {
            "mushroom": 5.18,
            "plasma": 0.13,
            "plastic": 5.48,
            "water": 0.06,
          },
          "energy": 2050,
          "energy_consumption": 340,
          "faction_production_multiplier": {
            "mushroom": 1,
            "plasma": 1,
            "plastic": 1,
            "water": 1,
          },
          "maximum_building_levels": 150,
          "neutral_photovoltaic_energy": 2050,
          "photovoltaic_optimization_level": 0,
          "pre_cell_earnings_per_second": {
            "mushroom": 5.18,
            "plasma": 0.12,
            "plastic": 5.48,
            "water": 0.06,
          },
          "pre_cell_energy": 2050,
          "production_energy_ratio": 1,
          "relic_production_lines": [],
          "resource_stock": {
            "mushroom": 14386,
            "plasma": 351,
            "plastic": 15196,
            "water": 162,
          },
          "technology_production_multiplier": {
            "mushroom": 1,
            "plasma": 1.1,
            "plastic": 1,
            "water": 1,
          },
          "warehouse_full_in_seconds": {
            "mushroom": 1855.984555984556,
            "plastic": 3066.423357664233,
          },
          "warehouse_space_remaining": {
            "mushroom": 9614,
            "plastic": 16804,
          },
          "warehouses_capacity": {
            "mushroom": 24000,
            "plastic": 32000,
          },
          "world_events": [],
        },
        "occupied_outpost": {
          "cell_resource_coefficient": {
            "mushroom": 1,
            "plasma": 1,
            "plastic": 1,
            "water": 1,
          },
          "earnings_per_second": {
            "mushroom": 6.32,
            "plasma": 0,
            "plastic": 3.24,
            "water": 0,
          },
          "faction_production_multiplier": {
            "mushroom": 1.1,
            "plasma": 1,
            "plastic": 0.9,
            "water": 1.2,
          },
          "pre_cell_earnings_per_second": {
            "mushroom": 5,
            "plasma": 0,
            "plastic": 3.6,
            "water": 0,
          },
          "resource_stock": {
            "mushroom": 2346,
            "plasma": 0,
            "plastic": 3012,
            "water": 0,
          },
          "technology_production_multiplier": {
            "mushroom": 1.15,
            "plasma": 1,
            "plastic": 1,
            "water": 1,
          },
          "warehouse_full_in_seconds": {
            "mushroom": 93.98734177215182,
            "plastic": 280.24691358024677,
          },
          "warehouses_capacity": {
            "mushroom": 2939.9999999999995,
            "plastic": 3919.9999999999995,
            "water": 0,
          },
        },
        "occupier": {
          "building_levels_used": 3,
          "cell_resource_coefficient": {
            "mushroom": 1,
            "plasma": 1,
            "plastic": 1,
            "water": 1,
          },
          "cell_solar_coefficient": 1,
          "earnings_per_second": {
            "mushroom": 3,
            "plasma": 0,
            "plastic": 3.6,
            "water": 0,
          },
          "energy": 80,
          "energy_consumption": 40,
          "faction_production_multiplier": {
            "mushroom": 1,
            "plasma": 1,
            "plastic": 1,
            "water": 1,
          },
          "maximum_building_levels": 150,
          "neutral_photovoltaic_energy": 80,
          "photovoltaic_optimization_level": 0,
          "pre_cell_earnings_per_second": {
            "mushroom": 3,
            "plasma": 0,
            "plastic": 3.6,
            "water": 0,
          },
          "pre_cell_energy": 80,
          "production_energy_ratio": 1,
          "relic_production_lines": [],
          "resource_stock": {
            "mushroom": 3000,
            "plasma": 0,
            "plastic": 4000,
            "water": 0,
          },
          "technology_production_multiplier": {
            "mushroom": 1,
            "plasma": 1,
            "plastic": 1,
            "water": 1,
          },
          "warehouse_full_in_seconds": {
            "mushroom": 0,
            "plastic": 0,
          },
          "warehouse_space_remaining": {
            "mushroom": 0,
            "plastic": 0,
          },
          "warehouses_capacity": {
            "mushroom": 3000,
            "plastic": 4000,
          },
          "world_events": [],
        },
        "relics": {
          "building_levels_used": 34,
          "cell_resource_coefficient": {
            "mushroom": 1.3,
            "plasma": 1,
            "plastic": 1.1,
            "water": 1.1,
          },
          "cell_solar_coefficient": 1.1,
          "earnings_per_second": {
            "mushroom": 14.72,
            "plasma": 0.19,
            "plastic": 4.24,
            "water": 0.08,
          },
          "energy": 3890,
          "energy_consumption": 650.1,
          "faction_production_multiplier": {
            "mushroom": 1.1,
            "plasma": 1,
            "plastic": 0.9,
            "water": 1.2,
          },
          "maximum_building_levels": 150,
          "neutral_photovoltaic_energy": 3075,
          "photovoltaic_optimization_level": 1,
          "pre_cell_earnings_per_second": {
            "mushroom": 7.46,
            "plasma": 0.15,
            "plastic": 4.76,
            "water": 0.07,
          },
          "pre_cell_energy": 3537,
          "production_energy_ratio": 1,
          "relic_production_lines": [
            {
              "multiplier": 1.2,
              "power_id": "heart.pulse",
              "relic_code": "strain_heart",
              "resource": "mushroom",
              "revealed": true,
            },
            {
              "multiplier": 0.9,
              "power_id": "heart.pulse",
              "relic_code": "strain_heart",
              "resource": "plastic",
              "revealed": true,
            },
            {
              "multiplier": 1.25,
              "power_id": "prism.focus",
              "relic_code": "ostrel_prism",
              "resource": "plasma",
              "revealed": true,
            },
          ],
          "resource_stock": {
            "mushroom": 54992,
            "plasma": 984,
            "plastic": 19200,
            "water": 338,
          },
          "technology_production_multiplier": {
            "mushroom": 1.15,
            "plasma": 1,
            "plastic": 1,
            "water": 1,
          },
          "warehouse_full_in_seconds": {
            "mushroom": 177.17391304347825,
            "plastic": 0,
          },
          "warehouse_space_remaining": {
            "mushroom": 2608,
            "plastic": 0,
          },
          "warehouses_capacity": {
            "mushroom": 57600,
            "plastic": 19200,
          },
          "world_events": [],
        },
        "stormed": {
          "building_levels_used": 32,
          "cell_resource_coefficient": {
            "mushroom": 0.9,
            "plasma": 1,
            "plastic": 1.2,
            "water": 1.1,
          },
          "cell_solar_coefficient": 1.1,
          "earnings_per_second": {
            "mushroom": 4.9,
            "plasma": 0.14,
            "plastic": 8.32,
            "water": 0.06,
          },
          "energy": 2983,
          "energy_consumption": 609,
          "faction_production_multiplier": {
            "mushroom": 1,
            "plasma": 1,
            "plastic": 1,
            "water": 1,
          },
          "maximum_building_levels": 150,
          "neutral_photovoltaic_energy": 2050,
          "photovoltaic_optimization_level": 2,
          "pre_cell_earnings_per_second": {
            "mushroom": 5.18,
            "plasma": 0.13,
            "plastic": 6.3,
            "water": 0.06,
          },
          "pre_cell_energy": 2712,
          "production_energy_ratio": 1,
          "relic_production_lines": [],
          "resource_stock": {
            "mushroom": 13200,
            "plasma": 602,
            "plastic": 30802,
            "water": 315,
          },
          "technology_production_multiplier": {
            "mushroom": 1.05,
            "plasma": 1.05,
            "plastic": 1.1,
            "water": 1,
          },
          "warehouse_full_in_seconds": {
            "mushroom": 3.712223272542564e-13,
            "plastic": 528.6057692307692,
          },
          "warehouse_space_remaining": {
            "mushroom": 1.8189894035458565e-12,
            "plastic": 4398,
          },
          "warehouses_capacity": {
            "mushroom": 13200.000000000002,
            "plastic": 35200,
          },
          "world_events": [],
        },
      }
    `)
  })

  it('the first pulse adds what the reads announced: the read stock at the pulse instant, within one unit of rate × elapsed, unless a warehouse or a tribute takes it', async () => {
    at(PULSES[0])
    const before = stocks()
    const rates: Record<string, { plastic: number, mushroom: number, plasma: number, water: number }> = {}
    const announced: Record<string, { plastic: number, mushroom: number, plasma: number, water: number }> = {}
    for (const name of Object.keys(cities)) {
      const read = await cityRead(name)
      rates[name] = read.earnings_per_second
      announced[name] = read.resource_stock
    }
    await progressGatherAllCities()
    const after = stocks()
    for (const name of [
      'stormed',
      'relics',
      'deficit',
      'occupier',
    ]) {
      for (const resource of [
        'plastic',
        'mushroom',
        'plasma',
        'water',
      ] as const) {
        expect(after[name][resource]).toBe(announced[name][resource])
        expect(Math.abs(after[name][resource] - before[name][resource] - 60 * rates[name][resource])).toBeLessThan(1)
      }
    }
  })
})
