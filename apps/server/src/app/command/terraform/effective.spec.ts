import { ProductionService } from '#app/service/production'
import { Factory } from '#adapter/factory'
import { EngineTerraformPort } from '#app/service/terraform/engine'
import type { Repository } from '#app/port/repository/generic'
import { BuildingCode } from '#core/building/constant/code'
import { BuildingEntity } from '#core/building/entity'
import { BuildingService } from '#core/building/service'
import { CityEntity } from '#core/city/entity'
import { FactionCode } from '#core/faction/constant/code'
import { OutpostType } from '#core/outpost/constant/type'
import { OutpostEntity } from '#core/outpost/entity'
import { TroopCode } from '#core/troop/constant/code'
import { TroopService } from '#core/troop/service'
import { CellEntity } from '#core/world/cell/entity'
import { Terrain } from '#core/world/value/terrain'

/** Every consumer reads the effective coefficient from the cell (slice 060 §1). */
describe('effective coefficients in production (slice 060)', () => {
  const improved = CellEntity.create({
    id: 'cell',
    coordinates: {
      x: 1,
      y: 1,
    },
    terrain: Terrain.PLAIN,
    resource_coefficient: {
      plastic: 0.8,
      mushroom: 1,
      plasma: 1,
      water: 1,
    },
    solar_coefficient: 0.6,
    improvement: {
      plastic: 0.4,
      mushroom: 3,
      water: 0,
      solar: 0.4,
    },
  })
  const city = CityEntity.create({
    id: 'city',
    name: 'Cendrelune',
    player_id: 'player',
    cell_id: improved.id,
  })

  const bind = (repository: Partial<Repository>) => {
    vi.spyOn(Factory, 'getRepository').mockReturnValue({
      player: {
        listByIds: vi.fn().mockResolvedValue([
          {
            id: 'player',
            faction_code: FactionCode.THE_CONFEDERATION,
          },
        ]),
      },
      technology: { listByPlayerIds: vi.fn().mockResolvedValue([]) },
      cell: { listByIds: vi.fn().mockResolvedValue([ improved ]) },
      ...repository,
    } as unknown as Repository)
  }

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('city production and the breakdown use base + bonus, capped at 3.5', async () => {
    bind({
      city: { get: vi.fn().mockResolvedValue(city) } as never,
      building: {
        listByCityIds: vi.fn().mockResolvedValue([
          BuildingEntity.create({
            id: 'solar',
            city_id: city.id,
            code: BuildingCode.SOLAR_PANEL,
            level: 10,
          }),
          BuildingEntity.create({
            id: 'recycling',
            city_id: city.id,
            code: BuildingCode.RECYCLING_PLANT,
            level: 1,
          }),
        ]),
      } as never,
    })
    const { breakdown } = await ProductionService.getCityProduction({
      city_id: city.id,
      player_id: 'player',
    })
    expect(breakdown.cell_resource_coefficient.plastic).toBeCloseTo(1.2)
    expect(breakdown.cell_resource_coefficient.mushroom).toBe(3.5)
    expect(breakdown.earnings_per_second.plastic).toBeCloseTo(BuildingService.getEarningsBySecond({
      code: BuildingCode.RECYCLING_PLANT,
      level: 1,
      coefficients: {
        plastic: 1.2,
        mushroom: 3.5,
        plasma: 1,
        water: 1,
      },
    }))
  })

  it('city energy uses the effective solar coefficient', async () => {
    bind({
      city: { get: vi.fn().mockResolvedValue(city) } as never,
      building: {
        listByCityIds: vi.fn().mockResolvedValue([
          BuildingEntity.create({
            id: 'solar',
            city_id: city.id,
            code: BuildingCode.SOLAR_PANEL,
            level: 3,
          }),
        ]),
      } as never,
    })
    const { energy } = await ProductionService.getCityProduction({
      city_id: city.id,
      player_id: 'player',
    })
    expect(energy.cell_solar_coefficient).toBeCloseTo(1)
  })

  it('outpost gathering uses the effective coefficients', async () => {
    const outpost = OutpostEntity.create({
      id: 'outpost',
      player_id: 'player',
      cell_id: improved.id,
      type: OutpostType.PERMANENT,
    })
    bind({
      outpost: { getById: vi.fn().mockResolvedValue(outpost) } as never,
      troop: {
        listByCellIds: vi.fn().mockResolvedValue([
          {
            code: TroopCode.RECYCLER,
            count: 5,
            cell_id: improved.id,
            player_id: 'player',
          },
        ]),
      } as never,
    })
    const breakdown = await ProductionService.getOutpostProductionBreakdown({ outpost_id: outpost.id })
    expect(breakdown.earnings_per_second.plastic).toBeCloseTo(TroopService.getEarningsBySecond({
      code: TroopCode.RECYCLER,
      count: 5,
      coefficients: improved.resource_coefficient,
    }))
    expect(breakdown.cell_resource_coefficient.plastic).toBeCloseTo(1.2)
  })

  it('spy reports read the improvement of the cell through the port, none when never improved', async () => {
    const getImprovement = vi.fn()
      .mockResolvedValueOnce({
        plastic: 0,
        mushroom: 0.2,
        water: 0,
        solar: 0,
      })
      .mockResolvedValueOnce({
        plastic: 0,
        mushroom: 0,
        water: 0,
        solar: 0,
      })
    bind({ cell: { getImprovement } as never })
    const port = new EngineTerraformPort()
    expect(await port.cellImprovement({ cell_id: 'cell' })).toEqual({
      plastic: 0,
      mushroom: 0.2,
      water: 0,
      solar: 0,
    })
    expect(await port.cellImprovement({ cell_id: 'cell' })).toBeNull()
  })
})
