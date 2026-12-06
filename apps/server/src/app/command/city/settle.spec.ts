import type { MockInstance } from 'vitest'
import { citySettle } from './settle'
import { Factory } from '#app/factory'
import { Repository } from '#app/port/repository/generic'
import { BuildingCode } from '#core/building/constant/code'
import { CityError } from '#core/city/error'
import { DefenseCode } from '#core/defense/constant/code'
import { OutpostType } from '#core/outpost/constant/type'
import { OutpostEntity } from '#core/outpost/entity'
import { OutpostError } from '#core/outpost/error'
import { ResourceStockEntity } from '#core/resources/resource-stock/entity'
import { TroopCode } from '#core/troop/constant/code'
import { TroopEntity } from '#core/troop/entity'
import { CellEntity } from '#core/world/cell/entity'
import { Terrain } from '#core/world/value/terrain'
import { id } from '#shared/identification'
import assert from 'assert'
import type { TerritoryPort } from '#app/port/territory'
import { TerritoryError } from '#core/territory/error'
import { spyObjectiveRecorder } from '#app/test-support/objective-recorder'
import { emptyExplorationRepositories } from '#app/test-support/exploration'

describe('citySettle', () => {
  const player_id = id()
  const other_player_id = id()
  const cell_id = id()
  const city_name = 'city_name'
  const outpost_id = id()
  const troop_id = id()

  let settler_troop: TroopEntity
  let outpost: OutpostEntity
  let cell: CellEntity

  let outpostDelete: MockInstance
  let cityCreate: MockInstance
  let buildingCreate: MockInstance
  let defenseCreate: MockInstance
  let troopUpdateOne: MockInstance
  let stockUpdateOne: MockInstance
  let camp_stock: ResourceStockEntity
  let repository: Pick<Repository, 'outpost' | 'city' | 'cell' | 'troop' | 'building' | 'resource_stock'>

  beforeEach(() => {
    outpost = OutpostEntity.create({
      id: outpost_id,
      player_id,
      cell_id,
      type: OutpostType.TEMPORARY
    })

    settler_troop = TroopEntity.create({
      id: troop_id,
      code: TroopCode.SETTLER,
      count: 1,
      player_id,
      cell_id,
      movement_id: null
    })

    cell = CellEntity.create({
      id: cell_id,
      coordinates: {
        x: 2,
        y: 3
      },
      terrain: Terrain.FOREST,
      resource_coefficient: {
        plastic: 1,
        mushroom: 1,
        plasma: 0
      },
      solar_coefficient: 1
    })

    outpostDelete = vi.fn().mockResolvedValue(undefined)
    cityCreate = vi.fn().mockResolvedValue(undefined)
    buildingCreate = vi.fn().mockResolvedValue(undefined)
    defenseCreate = vi.fn().mockResolvedValue(undefined)
    troopUpdateOne = vi.fn().mockResolvedValue(undefined)
    stockUpdateOne = vi.fn().mockResolvedValue(undefined)
    camp_stock = ResourceStockEntity.create({
      id: id(),
      cell_id,
      plastic: 500,
      mushroom: 300,
      plasma: 0,
      water: 0,
      last_plastic_gather: 1_000,
      last_mushroom_gather: 1_000,
      last_plasma_gather: 1_000,
      last_water_gather: 1_000
    })

    repository = {
      ...emptyExplorationRepositories(),
      outpost: {
        getById: vi.fn().mockResolvedValue(outpost),
        delete: outpostDelete
      } as unknown as Repository['outpost'],
      city: {
        count: vi.fn().mockResolvedValue(0),
        exist: vi.fn().mockResolvedValue(false),
        create: cityCreate
      } as unknown as Repository['city'],
      cell: {
        getById: vi.fn().mockResolvedValue(cell)
      } as unknown as Repository['cell'],
      troop: {
        listInCell: vi.fn().mockResolvedValue([ settler_troop ]),
        updateOne: troopUpdateOne
      } as unknown as Repository['troop'],
      building: { create: buildingCreate } as unknown as Repository['building'],
      defense: { create: defenseCreate } as unknown as Repository['defense'],
      resource_stock: {
        listByCellIds: vi.fn().mockResolvedValue([ camp_stock ]),
        updateOne: stockUpdateOne
      } as unknown as Repository['resource_stock']
    }

    vi.spyOn(Factory, 'getRepository').mockReturnValue(repository as unknown as Repository)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('should prevent player from settling a city if limit is reached', async () => {
    repository.city.count = vi.fn().mockResolvedValue(10000)

    await assert.rejects(
      () => citySettle({
        outpost_id,
        player_id,
        city_name
      }),
      new RegExp(CityError.LIMIT_REACHED)
    )
  })

  it('should prevent player from settling a city on another player outpost', async () => {
    repository.outpost.getById = vi.fn().mockResolvedValue(OutpostEntity.create({
      ...outpost,
      player_id: other_player_id
    }))

    await assert.rejects(
      () => citySettle({
        outpost_id,
        player_id,
        city_name
      }),
      new RegExp(OutpostError.NOT_OWNER)
    )
  })

  it('should prevent player from settling a city from permanent outpost', async () => {
    repository.outpost.getById = vi.fn().mockResolvedValue(OutpostEntity.create({
      ...outpost,
      type: OutpostType.PERMANENT
    }))

    await assert.rejects(
      () => citySettle({
        outpost_id,
        player_id,
        city_name
      }),
      new RegExp(CityError.CANNOT_SETTLE_ON_PERMANENT_OUTPOST)
    )
  })

  it('should prevent player from settling a city when there is no settler available', async () => {
    repository.troop.listInCell = vi.fn().mockResolvedValue([
      TroopEntity.create({
        ...settler_troop,
        count: 0
      })
    ])

    await assert.rejects(
      () => citySettle({
        outpost_id,
        player_id,
        city_name
      }),
      new RegExp(CityError.NO_SETTLER_AVAILABLE)
    )
  })

  it('refuses a city on sea, lake, peaks, mountains and drowned cities (slice 055)', async () => {
    for (const terrain of [
      Terrain.SEA,
      Terrain.LAKE,
      Terrain.PEAK,
      Terrain.MOUNTAIN,
      Terrain.DROWNED_CITY,
    ]) {
      repository.cell.getById = vi.fn().mockResolvedValue(CellEntity.create({
        ...cell,
        terrain,
      }))
      await assert.rejects(
        () => citySettle({
          outpost_id,
          player_id,
          city_name
        }),
        new RegExp(CityError.TERRAIN_NOT_LIVABLE)
      )
    }
  })

  it('founds a city on every livable terrain (slice 055)', async () => {
    for (const terrain of [
      Terrain.PLAIN,
      Terrain.MARSH,
      Terrain.DUNES,
      Terrain.HILLS,
      Terrain.MEGACITY,
    ]) {
      repository.cell.getById = vi.fn().mockResolvedValue(CellEntity.create({
        ...cell,
        terrain,
      }))
      await expect(citySettle({
        outpost_id,
        player_id,
        city_name
      })).resolves.toBeDefined()
    }
  })

  it('should prevent player from settling a city with an existing name', async () => {
    repository.city.exist = vi.fn().mockResolvedValue(true)

    await assert.rejects(
      () => citySettle({
        outpost_id,
        player_id,
        city_name
      }),
      new RegExp(CityError.ALREADY_EXISTS)
    )
  })

  it('should create a city with given name', async () => {
    const { city_id } = await citySettle({
      outpost_id,
      player_id,
      city_name
    })

    assert.strictEqual(cityCreate.mock.calls.length, 1)
    const created_city = cityCreate.mock.calls[0][0]
    assert.strictEqual(created_city.name, city_name)
    assert.strictEqual(created_city.cell_id, cell.id)
    assert.strictEqual(city_id, created_city.id)
  })

  it('should place the city in the world', async () => {
    await citySettle({
      outpost_id,
      player_id,
      city_name
    })

    const created_city = cityCreate.mock.calls[0][0]
    assert.strictEqual(created_city.cell_id, cell.id)
  })

  it('should create buildings for this city', async () => {
    await citySettle({
      outpost_id,
      player_id,
      city_name
    })

    assert.strictEqual(buildingCreate.mock.calls.length, Object.keys(BuildingCode).length)
    const created_city = cityCreate.mock.calls[0][0]
    buildingCreate.mock.calls.forEach(([ building ]) => {
      assert.strictEqual(building.city_id, created_city.id)
    })
  })

  it('should init every defense of the new city at count 0', async () => {
    await citySettle({
      outpost_id,
      player_id,
      city_name
    })

    assert.strictEqual(defenseCreate.mock.calls.length, Object.keys(DefenseCode).length)
    const created_city = cityCreate.mock.calls[0][0]
    defenseCreate.mock.calls.forEach(([ defense ]) => {
      assert.strictEqual(defense.city_id, created_city.id)
      assert.strictEqual(defense.player_id, player_id)
      assert.strictEqual(defense.count, 0)
    })
  })

  it('hands the new city to the fog: its disc is mapped (slice 064)', async () => {
    const changed = vi.spyOn(Factory.getFogPort(), 'onSettlementChanged')
    await citySettle({
      outpost_id,
      player_id,
      city_name
    })

    expect(changed).toHaveBeenCalledWith(expect.objectContaining({
      coordinates: cell.coordinates,
      gained: {
        player_id,
        kind: 'city',
      },
    }))
  })

  it('should provide the outpost to delete', async () => {
    await citySettle({
      outpost_id,
      player_id,
      city_name
    })

    assert.strictEqual(outpostDelete.mock.calls.length, 1)
    assert.strictEqual(outpostDelete.mock.calls[0][0], outpost.id)
  })

  it('starts the camp stock\'s gathering clocks at the founding, amounts unchanged (slice 006 gathering fix)', async () => {
    vi.useFakeTimers({ now: 5_000_000 })
    try {
      await citySettle({
        outpost_id,
        player_id,
        city_name
      })
    } finally {
      vi.useRealTimers()
    }

    expect(repository.resource_stock.listByCellIds).toHaveBeenCalledWith([ cell_id ])
    expect(stockUpdateOne).toHaveBeenCalledTimes(1)
    expect(stockUpdateOne.mock.calls[0][0]).toMatchObject({
      id: camp_stock.id,
      plastic: 500,
      mushroom: 300,
      last_plastic_gather: 5_000_000,
      last_mushroom_gather: 5_000_000,
      last_plasma_gather: 5_000_000,
      last_water_gather: 5_000_000
    })
  })

  it('founds the city even without a stock row on the cell', async () => {
    repository.resource_stock.listByCellIds = vi.fn().mockResolvedValue([])

    await citySettle({
      outpost_id,
      player_id,
      city_name
    })

    expect(cityCreate).toHaveBeenCalledTimes(1)
    expect(stockUpdateOne).not.toHaveBeenCalled()
  })

  it('should remove one settler from the original outpost troops', async () => {
    await citySettle({
      outpost_id,
      player_id,
      city_name
    })

    assert.strictEqual(troopUpdateOne.mock.calls.length, 1)
    const updated_troop = troopUpdateOne.mock.calls[0][0]
    assert.strictEqual(updated_troop.id, settler_troop.id)
    assert.strictEqual(updated_troop.count, 0)
  })

  it('should prevent settling when no founder troop is on the cell', async () => {
    repository.troop.listInCell = vi.fn().mockResolvedValue([])

    await assert.rejects(
      () => citySettle({
        outpost_id,
        player_id,
        city_name
      }),
      new RegExp(CityError.NO_SETTLER_AVAILABLE)
    )
  })

  it('should consume an assembler as the founder troop', async () => {
    const assembler_troop = TroopEntity.create({
      ...settler_troop,
      code: TroopCode.ASSEMBLER
    })
    repository.troop.listInCell = vi.fn().mockResolvedValue([ assembler_troop ])

    await citySettle({
      outpost_id,
      player_id,
      city_name
    })

    const updated_troop = troopUpdateOne.mock.calls[0][0]
    assert.strictEqual(updated_troop.code, TroopCode.ASSEMBLER)
    assert.strictEqual(updated_troop.count, 0)
  })

  it('counts cities_founded (slice 052)', async () => {
    const recorder = spyObjectiveRecorder()
    await citySettle({
      outpost_id,
      player_id,
      city_name
    })
    assert.deepStrictEqual(recorder.count.mock.calls, [
      [
        {
          player_id,
          counter: 'cities_founded'
        }
      ]
    ])
  })

  describe('territory (slice 065)', () => {
    it('refuses a city when the camp cell lies in another player territory', async () => {
      const assertMaySettle = vi.fn().mockRejectedValue(new Error(TerritoryError.CELL_CLAIMED))
      vi.spyOn(Factory, 'getTerritoryPort').mockReturnValue({
        assertMaySettle,
        onSettlementChanged: vi.fn(),
      } as unknown as TerritoryPort)

      await assert.rejects(() => citySettle({
        outpost_id,
        player_id,
        city_name,
      }), new RegExp(TerritoryError.CELL_CLAIMED))
      expect(assertMaySettle).toHaveBeenCalledWith({
        player_id,
        cell: { cell_id: cell.id },
        lock: true,
      })
      expect(cityCreate).not.toHaveBeenCalled()
    })

    it('claims the diamond of the new city from its founding', async () => {
      const onSettlementChanged = vi.fn().mockResolvedValue(undefined)
      vi.spyOn(Factory, 'getTerritoryPort').mockReturnValue({
        assertMaySettle: vi.fn().mockResolvedValue(undefined),
        onSettlementChanged,
      } as unknown as TerritoryPort)

      await citySettle({
        outpost_id,
        player_id,
        city_name,
      })

      const created_city = cityCreate.mock.calls[0][0]
      expect(onSettlementChanged).toHaveBeenCalledWith({
        cell: { coordinates: cell.coordinates },
        kind: 'city',
        at: created_city.claimed_since,
      })
      expect(created_city.claimed_since).toBeGreaterThan(0)
    })
  })
})
