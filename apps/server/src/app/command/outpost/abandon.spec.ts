import assert from 'assert'
import { abandonOutpost } from '#app/command/outpost/abandon'
import { Factory } from '#adapter/factory'
import { AppService } from '#app/service'
import type { JobQueue } from '#app/port/job-queue'
import type { Repository } from '#app/port/repository/generic'
import { CityEntity } from '#core/city/entity'
import { AppEvent } from '#core/events'
import { OutpostType } from '#core/outpost/constant/type'
import { OutpostEntity } from '#core/outpost/entity'
import { OutpostError } from '#core/outpost/error'
import { ResourceStockEntity } from '#core/resources/resource-stock/entity'
import { TroopCode } from '#core/troop/constant/code'
import { MovementAction } from '#core/troop/constant/movement-action'
import { TroopEntity } from '#core/troop/entity'
import type { MovementEntity } from '#core/troop/movement/entity'
import { CellEntity } from '#core/world/cell/entity'
import { Terrain } from '#core/world/value/terrain'
import * as time from '#shared/time'

const cellAt = (id: string, x: number, y: number) => CellEntity.create({
  id,
  coordinates: {
    x,
    y,
  },
  terrain: Terrain.PLAIN,
  resource_coefficient: {
    plastic: 1,
    mushroom: 1,
    plasma: 1,
    water: 1,
  },
  solar_coefficient: 1,
})

describe('abandonOutpost (slice 058)', () => {
  const outpost_cell = cellAt('cell-outpost', 10, 10)
  const city_cell = cellAt('cell-city', 14, 10)
  const outpost = OutpostEntity.create({
    id: 'outpost',
    player_id: 'player',
    cell_id: outpost_cell.id,
    type: OutpostType.PERMANENT,
  })
  let movements: MovementEntity[]
  let created_movements: MovementEntity[]
  let updated_troops: TroopEntity[]
  let deleted_troops: string[]
  let deleted_outposts: string[]
  let saved_stocks: ResourceStockEntity[]
  let battles: number
  let work: unknown
  let scheduled: { movement_id: string, execute_at: number }[]
  let route_hook: ReturnType<typeof vi.fn>
  let emit: ReturnType<typeof vi.fn>

  beforeEach(() => {
    movements = []
    created_movements = []
    updated_troops = []
    deleted_troops = []
    deleted_outposts = []
    saved_stocks = []
    battles = 0
    work = null
    scheduled = []
    route_hook = vi.fn()
    emit = vi.fn()
    const troops = [
      TroopEntity.create({
        id: 'harvester',
        player_id: 'player',
        cell_id: outpost_cell.id,
        code: TroopCode.HARVESTER,
        count: 1,
        movement_id: null,
      }),
      TroopEntity.create({
        id: 'hauler',
        player_id: 'player',
        cell_id: outpost_cell.id,
        code: TroopCode.HAULER,
        count: 0,
        movement_id: null,
      }),
    ]
    vi.spyOn(time, 'now').mockReturnValue(1_000_000)
    vi.spyOn(Factory, 'getRepository').mockReturnValue({
      outpost: {
        getById: vi.fn().mockResolvedValue(outpost),
        delete: vi.fn(async (id: string) => {
          deleted_outposts.push(id)
        }),
      },
      cell: { getById: vi.fn(async (id: string) => id === outpost_cell.id ? outpost_cell : city_cell) },
      battle: { countInProgressByTarget: vi.fn(async () => battles) },
      movement: {
        list: vi.fn(async () => movements),
        create: vi.fn(async (movement: MovementEntity) => {
          created_movements.push(movement)
        }),
      },
      terraform: { findWorkByOutpost: vi.fn(async () => work) },
      troop: {
        listInCell: vi.fn().mockResolvedValue(troops),
        updateOne: vi.fn(async (troop: TroopEntity) => {
          updated_troops.push(troop)
        }),
        delete: vi.fn(async (id: string) => {
          deleted_troops.push(id)
        }),
      },
      city: {
        list: vi.fn().mockResolvedValue([
          CityEntity.create({
            id: 'city',
            player_id: 'player',
            name: 'Ville',
            cell_id: city_cell.id,
          }) 
        ]) 
      },
      resource_stock: {
        getByCellId: vi.fn().mockResolvedValue(ResourceStockEntity.create({
          id: 'stock',
          cell_id: outpost_cell.id,
          plastic: 900,
          mushroom: 400,
          plasma: 3,
          water: 0,
          last_plastic_gather: 0,
          last_mushroom_gather: 0,
          last_plasma_gather: 0,
          last_water_gather: 0,
        })),
        updateOne: vi.fn(async (stock: ResourceStockEntity) => {
          saved_stocks.push(stock)
        }),
      },
    } as unknown as Repository)
    vi.spyOn(Factory, 'getJobQueue').mockReturnValue({
      scheduleTroopMovementFinish: vi.fn(async (args: { movement_id: string, execute_at: number }) => {
        scheduled.push(args)
        return 'job'
      }),
    } as unknown as JobQueue)
    vi.spyOn(Factory, 'getResourceRoutePort').mockReturnValue({ onSettlementBattle: route_hook } as never)
    vi.spyOn(Factory, 'getEventBus').mockReturnValue({ emit } as never)
    vi.spyOn(Factory, 'getWorldEventService').mockReturnValue({ getMovementDurationMultiplier: () => 1 } as never)
    vi.spyOn(AppService, 'getTacticalPropulsionLevel').mockResolvedValue(0)
    vi.spyOn(AppService, 'getLogisticsModifier').mockResolvedValue({
      transport_capacity: 1,
      non_combat_speed: 1,
    } as never)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('sends the troops home to the nearest city, loses the stock and frees the cell', async () => {
    const result = await abandonOutpost({
      player_id: 'player',
      outpost_id: 'outpost',
    })

    assert.strictEqual(created_movements.length, 1)
    assert.strictEqual(created_movements[0].action, MovementAction.BASE)
    assert.strictEqual(created_movements[0].is_return, true)
    assert.deepStrictEqual(created_movements[0].destination, {
      x: 14,
      y: 10,
    })
    assert.deepStrictEqual(updated_troops.map(troop => [
      troop.id,
      troop.movement_id,
    ]), [
      [
        'harvester',
        created_movements[0].id,
      ] 
    ])
    assert.deepStrictEqual(deleted_troops, [ 'hauler' ])
    assert.deepStrictEqual([
      saved_stocks[0].plastic,
      saved_stocks[0].mushroom,
      saved_stocks[0].plasma,
    ], [
      0,
      0,
      0,
    ])
    assert.deepStrictEqual(deleted_outposts, [ 'outpost' ])
    assert.strictEqual(scheduled[0].movement_id, created_movements[0].id)
    assert.strictEqual(route_hook.mock.calls[0][0].lost.id, 'outpost')
    assert.strictEqual(emit.mock.calls[0][0], AppEvent.OutpostDeleted)
    assert.strictEqual(result.movement_id, created_movements[0].id)
  })

  it('is refused while a battle runs on the outpost', async () => {
    battles = 1
    await assert.rejects(() => abandonOutpost({
      player_id: 'player',
      outpost_id: 'outpost',
    }), new RegExp(OutpostError.ABANDON_BLOCKED))
    assert.deepStrictEqual(deleted_outposts, [])
  })

  it('is refused while own troops travel to it or an improvement is under way', async () => {
    movements = [
      {
        destination: {
          x: 10,
          y: 10,
        }
      } as MovementEntity
    ]
    await assert.rejects(() => abandonOutpost({
      player_id: 'player',
      outpost_id: 'outpost',
    }), new RegExp(OutpostError.ABANDON_BLOCKED))

    movements = []
    work = { id: 'work' }
    await assert.rejects(() => abandonOutpost({
      player_id: 'player',
      outpost_id: 'outpost',
    }), new RegExp(OutpostError.ABANDON_BLOCKED))
  })

  it('is refused for another player\'s outpost', async () => {
    await assert.rejects(() => abandonOutpost({
      player_id: 'someone-else',
      outpost_id: 'outpost',
    }), new RegExp(OutpostError.NOT_OWNER))
  })
})
