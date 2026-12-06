import { CityGetQuery } from '#app/query/city/get'
import { AppService } from '#app/service'
import { ProductionService } from '#app/service/production'
import { Factory } from '#app/factory'
import { Repository } from '#app/port/repository/generic'
import { BuildingCode } from '#core/building/constant/code'
import { BuildingEntity } from '#core/building/entity'
import { CityEntity } from '#core/city/entity'
import { FactionCode } from '#core/faction/constant/code'
import { CellEntity } from '#core/world/cell/entity'
import { Terrain } from '#core/world/value/terrain'
import { TechnologyCode } from '#core/technology/constant/code'
import { TechnologyEntity } from '#core/technology/entity'
import * as time from '#shared/time'
import { testResourceStock } from '../../test-support/resource-stock'
import type { MockInstance } from 'vitest'
import { id } from '#shared/identification'

describe('CityGetQuery', () => {
  const player_id = id()
  const cell_id = id()
  let city: CityEntity
  let cell: CellEntity
  let repository: Pick<Repository, 'building' | 'city' | 'cell' | 'player' | 'resource_stock' | 'technology'>
  let technology_levels: TechnologyEntity[]
  let nowSpy: MockInstance

  beforeEach(() => {
    nowSpy = vi.spyOn(time, 'now').mockReturnValue(0)
    cell = CellEntity.create({
      id: cell_id,
      coordinates: {
        x: 1,
        y: 2 },
      terrain: Terrain.FOREST,
      resource_coefficient: {
        plastic: 1,
        mushroom: 1,
        plasma: 1
      },
      solar_coefficient: 1
    })
    city = CityEntity.initCity({
      name: 'dummy',
      player_id,
      cell_id: cell.id
    })

    technology_levels = []
    repository = {
      building: {
        getTotalLevels: vi.fn().mockResolvedValue(7),
        listByCityIds: vi.fn().mockResolvedValue([
          BuildingEntity.create({
            id: id(),
            city_id: city.id,
            code: BuildingCode.SOLAR_PANEL,
            level: 2,
          }),
        ]),
      } as unknown as Repository['building'],
      city: { get: vi.fn().mockResolvedValue(city) } as unknown as Repository['city'],
      cell: { listByIds: vi.fn().mockResolvedValue([ cell ]) } as unknown as Repository['cell'],
      player: {
        listByIds: vi.fn().mockResolvedValue([
          {
            id: player_id,
            faction_code: FactionCode.THE_CONFEDERATION,
          },
        ]),
      } as unknown as Repository['player'],
      resource_stock: {
        getByCellId: vi.fn().mockResolvedValue(testResourceStock({
          cell_id: cell.id,
          plastic: 0,
          mushroom: 0,
          plasma: 0
        })) } as unknown as Repository['resource_stock'],
      technology: { listByPlayerIds: vi.fn().mockImplementation(async () => technology_levels) } as unknown as Repository['technology'] }

    vi.spyOn(Factory, 'getRepository').mockReturnValue(repository as unknown as Repository)
    // Energy is computed for real from the solar panel; production, consumption and warehouses are pinned.
    const getCityProduction = ProductionService.getCityProduction.bind(ProductionService)
    vi.spyOn(ProductionService, 'getCityProduction').mockImplementation(async args => {
      const production = await getCityProduction(args)
      return {
        ...production,
        breakdown: {
          ...production.breakdown,
          earnings_per_second: {
            plastic: 1,
            mushroom: 2,
            plasma: 0
          },
        },
        energy_consumption: {
          energy_consumption: 4,
          non_production_consumption: 0,
          production_consumption: 4,
          production_energy_ratio: 1,
          energy_supply: 120
        },
        warehouses_capacity: {
          plastic: 100,
          mushroom: 100
        },
      }
    })
    vi.spyOn(AppService, 'getCityMaximumBuildingLevels').mockResolvedValue(42)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('returns building_levels_used from getTotalLevels', async () => {
    const result = await new CityGetQuery().run({
      city_id: city.id,
      player_id
    })

    expect(result.building_levels_used).toBe(7)
    expect(result.maximum_building_levels).toBe(42)
    expect(repository.building.getTotalLevels).toHaveBeenCalledWith({ city_id: city.id })
  })

  it('leaves « Surélévation » levels out of building_levels_used, as the upgrade check does', async () => {
    const raisedCodes = vi.spyOn(Factory.getGuildPort(), 'raisedCodes').mockResolvedValue([ BuildingCode.RESEARCH_LAB ])

    const result = await new CityGetQuery().run({
      city_id: city.id,
      player_id
    })

    expect(raisedCodes).toHaveBeenCalledWith({ city_id: city.id })
    expect(result.building_levels_used).toBe(6)
  })

  it('reads the cap from the Agrandissement level: « 180 / 200 » at level 1 (slice 074)', async () => {
    vi.mocked(AppService.getCityMaximumBuildingLevels).mockRestore()
    repository.building.list = vi.fn().mockResolvedValue([
      BuildingEntity.create({
        id: id(),
        city_id: city.id,
        code: BuildingCode.CITY_EXTENSION,
        level: 1,
      }),
    ])
    // The repository already leaves the Enceinte and the Agrandissement out; one raised level comes off too.
    repository.building.getTotalLevels = vi.fn().mockResolvedValue(181)
    vi.spyOn(Factory.getGuildPort(), 'raisedCodes').mockResolvedValue([ BuildingCode.RESEARCH_LAB ])

    const result = await new CityGetQuery().run({
      city_id: city.id,
      player_id
    })

    expect(repository.building.list).toHaveBeenCalledWith({
      city_id: city.id,
      codes: [ BuildingCode.CITY_EXTENSION ],
    })
    expect(result.maximum_building_levels).toBe(200)
    expect(result.building_levels_used).toBe(180)
  })

  it('returns warehouse_full_in_seconds after 50s of accrual', async () => {
    nowSpy.mockReturnValue(50_000)

    const result = await new CityGetQuery().run({
      city_id: city.id,
      player_id 
    })

    expect(result.warehouse_full_in_seconds).toEqual({
      plastic: 50,
      mushroom: 0
    })
  })

  it('returns energy from solar panel level', async () => {
    const result = await new CityGetQuery().run({
      city_id: city.id,
      player_id
    })

    expect(result.energy).toBe(120)
    expect(result.pre_cell_energy).toBe(120)
    expect(result.neutral_photovoltaic_energy).toBe(120)
    expect(result.photovoltaic_optimization_level).toBe(0)
    expect(result.cell_solar_coefficient).toBe(1)
    expect(result.energy_consumption).toBe(4)
    expect(result.production_energy_ratio).toBe(1)
  })

  it('returns boosted energy when photovoltaic optimization is researched', async () => {
    technology_levels = [
      TechnologyEntity.create({
        id: id(),
        player_id,
        code: TechnologyCode.PHOTOVOLTAIC_OPTIMIZATION,
        level: 1
      }),
    ]

    const result = await new CityGetQuery().run({
      city_id: city.id,
      player_id
    })

    expect(result.energy).toBe(138)
    expect(result.pre_cell_energy).toBe(138)
    expect(result.neutral_photovoltaic_energy).toBe(120)
    expect(result.photovoltaic_optimization_level).toBe(1)
  })
})
