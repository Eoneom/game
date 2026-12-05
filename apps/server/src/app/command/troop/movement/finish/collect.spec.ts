import type { MockInstance } from 'vitest'
import assert from 'assert'
import { Factory } from '#adapter/factory'
import { finishTroopCollectMovement } from '#app/command/troop/movement/finish/collect'
import { JobQueue } from '#app/port/job-queue'
import { Repository } from '#app/port/repository/generic'
import { WorldEventPort } from '#app/port/world-event'
import { AppService } from '#app/service'
import { ProductionService } from '#app/service/production'
import { testResourceStock } from '#app/test-support/resource-stock'
import { testWreckageRepositories } from '#app/test-support/wreckage'
import { ReportType } from '#core/communication/value/report-type'
import { TroopCode } from '#core/troop/constant/code'
import { MovementAction } from '#core/troop/constant/movement-action'
import { MovementKind } from '#core/troop/constant/movement-kind'
import { TroopEntity } from '#core/troop/entity'
import { MovementEntity } from '#core/troop/movement/entity'
import { CellWreckage } from '#core/wreckage/type'
import { CellEntity } from '#core/world/cell/entity'
import { Terrain } from '#core/world/value/terrain'
import { spyObjectiveRecorder } from '#app/test-support/objective-recorder'

/** « Récupérer » arrival (slice 048). */
describe('finishTroopCollectMovement', () => {
  const home = {
    x: 1,
    y: 1
  }
  const field = {
    x: 4,
    y: 5
  }
  const cellAt = (coordinates: { x: number, y: number }) => CellEntity.create({
    id: `cell-${coordinates.x}-${coordinates.y}`,
    coordinates,
    terrain: Terrain.FOREST,
    resource_coefficient: {
      plastic: 1,
      mushroom: 1,
      plasma: 0,
      water: 0
    },
    solar_coefficient: 1
  })

  let wreck: ReturnType<typeof testWreckageRepositories>
  let movements: Map<string, MovementEntity>
  let troops: Map<string, TroopEntity[]>
  let reportCreate: MockInstance
  let movementCreate: MockInstance
  let movementDelete: MockInstance
  let troopUpdateOne: MockInstance
  let stockUpdateOne: MockInstance
  let onWreckageEmptied: MockInstance
  let owns_home: boolean

  const send = ({
    player_id,
    movement_id,
    origin = home,
    destination = field,
    transporters = 0,
    recyclers = 0,
  }: {
    player_id: string
    movement_id: string
    origin?: { x: number, y: number }
    destination?: { x: number, y: number }
    transporters?: number
    recyclers?: number
  }) => {
    movements.set(movement_id, MovementEntity.create({
      id: movement_id,
      player_id,
      action: MovementAction.COLLECT,
      origin,
      destination,
    }))
    const list: TroopEntity[] = []
    if (transporters) {
      list.push(TroopEntity.create({
        id: `${movement_id}-transporter`,
        player_id,
        code: TroopCode.LIGHT_TRANSPORTER,
        count: transporters,
        cell_id: null,
        movement_id
      }))
    }
    if (recyclers) {
      list.push(TroopEntity.create({
        id: `${movement_id}-recycler`,
        player_id,
        code: TroopCode.RECYCLER,
        count: recyclers,
        cell_id: null,
        movement_id
      }))
    }
    troops.set(movement_id, list)
  }

  const setup = (storage: CellWreckage[]) => {
    wreck = testWreckageRepositories(storage)
    vi.spyOn(Factory, 'getRepository').mockReturnValue({
      ...wreck.repositories,
      movement: {
        getById: vi.fn(async (movement_id: string) => movements.get(movement_id)),
        create: movementCreate,
        delete: movementDelete,
      },
      troop: {
        listByMovement: vi.fn(async ({ movement_id }: { movement_id: string }) => troops.get(movement_id) ?? []),
        listInCell: vi.fn().mockResolvedValue([]),
        updateOne: troopUpdateOne,
        delete: vi.fn().mockResolvedValue(undefined),
      },
      cell: { getCell: vi.fn(async ({ coordinates }: { coordinates: { x: number, y: number } }) => cellAt(coordinates)) },
      city: {
        searchByCell: vi.fn(async () => owns_home
          ? {
            id: 'home-city',
            isOwnedBy: (id: string) => id === 'p1'
          }
          : null),
      },
      outpost: { searchByCell: vi.fn().mockResolvedValue(null) },
      resource_stock: {
        getByCellId: vi.fn().mockResolvedValue(testResourceStock({
          cell_id: cellAt(home).id,
          plastic: 9_000,
          mushroom: 0,
        })),
        updateOne: stockUpdateOne,
      },
      report: { create: reportCreate },
      player: {
        listByIds: vi.fn(async (ids: string[]) => ids.map(id => ({
          id,
          system_controlled: false
        }))),
      },
    } as unknown as Repository)
  }

  beforeEach(() => {
    movements = new Map()
    troops = new Map()
    owns_home = false
    reportCreate = vi.fn().mockResolvedValue(undefined)
    movementCreate = vi.fn().mockResolvedValue(undefined)
    movementDelete = vi.fn().mockResolvedValue(undefined)
    troopUpdateOne = vi.fn().mockResolvedValue(undefined)
    stockUpdateOne = vi.fn().mockResolvedValue(undefined)
    onWreckageEmptied = vi.fn().mockResolvedValue(undefined)
    vi.spyOn(AppService, 'getLogisticsModifier').mockResolvedValue({
      transport_capacity: 1,
      non_combat_speed: 1
    })
    vi.spyOn(AppService, 'getTacticalPropulsionLevel').mockResolvedValue(0)
    vi.spyOn(ProductionService, 'getCityWarehousesCapacity').mockResolvedValue({
      plastic: 10_000,
      mushroom: 10_000,
    })
    vi.spyOn(Factory, 'getJobQueue').mockReturnValue({ scheduleTroopMovementFinish: vi.fn().mockResolvedValue('job') } as unknown as JobQueue)
    vi.spyOn(Factory, 'getWorldEventPort').mockReturnValue({ onWreckageEmptied } as unknown as WorldEventPort)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  const stored = (plastic: number, mushroom: number, plasma: number, world_event_id: string | null = null): CellWreckage => ({
    cell_id: cellAt(field).id,
    plastic,
    mushroom,
    plasma,
    visible: world_event_id !== null,
    world_event_id,
  })

  it('takes plasma, plastic then mushroom up to capacity, keeps the remainder and rides home with it', async () => {
    setup([ stored(9_000, 5_000, 800) ])
    // 1 light transporter (10 000) + 10 recyclers (200 each) = 12 000.
    send({
      player_id: 'p1',
      movement_id: 'm1',
      transporters: 1,
      recyclers: 10
    })

    const result = await finishTroopCollectMovement({
      player_id: 'p1',
      movement_id: 'm1',
      arrived_at: 1_000
    })

    const report = reportCreate.mock.calls[0][0]
    assert.strictEqual(report.type, ReportType.COLLECT)
    assert.deepStrictEqual(report.troops, [
      {
        code: TroopCode.LIGHT_TRANSPORTER,
        count: 1
      },
      {
        code: TroopCode.RECYCLER,
        count: 10
      },
    ])
    assert.deepStrictEqual(report.resources, {
      plastic: 9_000,
      mushroom: 2_200,
      plasma: 800,
      water: 0
    })
    assert.deepStrictEqual(report.remaining_resources, {
      plastic: 0,
      mushroom: 2_800,
      plasma: 0,
      water: 0
    })
    assert.deepStrictEqual(wreck.knowledge.get(`p1:${cellAt(field).id}`), {
      player_id: 'p1',
      cell_id: cellAt(field).id,
      plastic: 0,
      mushroom: 2_800,
      plasma: 0,
      seen_at: 1_000,
      source: 'collect',
    })

    assert.ok(result.base_movement)
    assert.strictEqual(result.base_movement.getKind(), MovementKind.RETURN)
    assert.deepStrictEqual(result.base_movement.resources, {
      plastic: 9_000,
      mushroom: 2_200,
      plasma: 800,
      water: 0
    })
    assert.deepStrictEqual(result.base_movement.destination, home)
  })

  it('serves collectors in arrival order: the second gets the rest, the third finds nothing', async () => {
    setup([ stored(15_000, 0, 0) ])
    wreck.knowledge.set(`p3:${cellAt(field).id}`, {
      player_id: 'p3',
      cell_id: cellAt(field).id,
      plastic: 15_000,
      mushroom: 0,
      plasma: 0,
      seen_at: 1,
      source: 'spy'
    })
    send({
      player_id: 'p1',
      movement_id: 'm1',
      transporters: 1
    })
    send({
      player_id: 'p2',
      movement_id: 'm2',
      transporters: 1
    })
    send({
      player_id: 'p3',
      movement_id: 'm3',
      recyclers: 1
    })

    await finishTroopCollectMovement({
      player_id: 'p1',
      movement_id: 'm1',
      arrived_at: 1_000
    })
    // Another player's pickup never updates p3's record.
    assert.strictEqual(wreck.knowledge.get(`p3:${cellAt(field).id}`)?.plastic, 15_000)
    await finishTroopCollectMovement({
      player_id: 'p2',
      movement_id: 'm2',
      arrived_at: 1_001
    })
    await finishTroopCollectMovement({
      player_id: 'p3',
      movement_id: 'm3',
      arrived_at: 1_002
    })

    const collected = reportCreate.mock.calls.map(([ report ]) => report.resources.plastic)
    assert.deepStrictEqual(collected, [
      10_000,
      5_000,
      0
    ])
    assert.strictEqual(wreck.storage.has(cellAt(field).id), false)
    assert.strictEqual(wreck.knowledge.has(`p3:${cellAt(field).id}`), false)
    assert.strictEqual(wreck.knowledge.has(`p2:${cellAt(field).id}`), false)
    expect(onWreckageEmptied).not.toHaveBeenCalled()
  })

  it('tells world events once when a pickup empties event wreckage (slice 053)', async () => {
    setup([ stored(100, 0, 0, 'event-1') ])
    send({
      player_id: 'p1',
      movement_id: 'm1',
      transporters: 1
    })
    send({
      player_id: 'p2',
      movement_id: 'm2',
      transporters: 1
    })

    await finishTroopCollectMovement({
      player_id: 'p1',
      movement_id: 'm1',
      arrived_at: 1_000
    })
    await finishTroopCollectMovement({
      player_id: 'p2',
      movement_id: 'm2',
      arrived_at: 1_001
    })

    expect(onWreckageEmptied).toHaveBeenCalledTimes(1)
    expect(onWreckageEmptied).toHaveBeenCalledWith({
      world_event_id: 'event-1',
      at: 1_000
    })
  })

  it('local pickup deposits in place, returns the overflow to the cell and re-stations the troops', async () => {
    owns_home = true
    setup([
      {
        ...stored(3_000, 0, 50),
        cell_id: cellAt(home).id
      } 
    ])
    send({
      player_id: 'p1',
      movement_id: 'm1',
      origin: home,
      destination: home,
      transporters: 1
    })

    const result = await finishTroopCollectMovement({
      player_id: 'p1',
      movement_id: 'm1',
      arrived_at: 1_000
    })

    assert.strictEqual(result.base_movement, null)
    assert.strictEqual(movementCreate.mock.calls.length, 0)
    // The stock holds 9 000 / 10 000 plastic: 1 000 fit, 2 000 go back to the cell.
    assert.strictEqual(stockUpdateOne.mock.calls[0][0].plastic, 10_000)
    assert.strictEqual(stockUpdateOne.mock.calls[0][0].plasma, 50)
    assert.deepStrictEqual(reportCreate.mock.calls[0][0].resources, {
      plastic: 1_000,
      mushroom: 0,
      plasma: 50,
      water: 0
    })
    assert.strictEqual(wreck.storage.get(cellAt(home).id)?.plastic, 2_000)
    const stationed = troopUpdateOne.mock.calls[0][0] as TroopEntity
    assert.strictEqual(stationed.movement_id, null)
    assert.strictEqual(stationed.cell_id, cellAt(home).id)
    assert.strictEqual(movementDelete.mock.calls[0][0], 'm1')
  })

  it('counts wreckage_collected with what the collectors actually kept (slice 052)', async () => {
    const recorder = spyObjectiveRecorder()
    owns_home = true
    setup([
      {
        ...stored(3_000, 0, 50),
        cell_id: cellAt(home).id
      }
    ])
    send({
      player_id: 'p1',
      movement_id: 'm1',
      origin: home,
      destination: home,
      transporters: 1
    })
    await finishTroopCollectMovement({
      player_id: 'p1',
      movement_id: 'm1',
      arrived_at: 1_000
    })
    // 1 000 plastic and 50 plasma deposited, 2 000 plastic back to the cell.
    expect(recorder.count.mock.calls).toEqual([
      [
        {
          player_id: 'p1',
          counter: 'wreckage_collected',
          delta: 1_050
        }
      ]
    ])
  })
})
