import type { MockInstance } from 'vitest'
import assert from 'assert'
import { createTroopMovement } from '#app/command/troop/movement/create'
import { Factory } from '#adapter/factory'
import { AppService } from '#app/service'
import { JobQueue } from '#app/port/job-queue'
import { Repository } from '#app/port/repository/generic'
import { CityEntity } from '#core/city/entity'
import { TroopCode } from '#core/troop/constant/code'
import { MovementAction } from '#core/troop/constant/movement-action'
import { MovementKind } from '#core/troop/constant/movement-kind'
import { TroopEntity } from '#core/troop/entity'
import { TroopError } from '#core/troop/error'
import { MovementEntity } from '#core/troop/movement/entity'
import { WreckageError } from '#core/wreckage/error'
import { CellEntity } from '#core/world/cell/entity'
import { CellType } from '#core/world/value/cell-type'
import { ExplorationEntity } from '#core/world/exploration/entity'
import { scaleGameDurationMs } from '#shared/game-time-scale'

/** « Récupérer » creation rules (slice 048). */
describe('createTroopMovement collect', () => {
  const player_id = 'collector'
  const origin = {
    x: 1,
    y: 1
  }
  const destination = {
    x: 4,
    y: 5
  }
  const cellAt = (coordinates: { x: number, y: number }) => CellEntity.create({
    id: `cell-${coordinates.x}-${coordinates.y}`,
    coordinates,
    type: CellType.FOREST,
    resource_coefficient: {
      plastic: 1,
      mushroom: 1,
      plasma: 0,
      water: 0
    },
    solar_coefficient: 1
  })
  const stack = (code: TroopCode, count: number) => TroopEntity.create({
    id: `troop-${code}`,
    code,
    count,
    player_id,
    cell_id: cellAt(origin).id,
    movement_id: null
  })

  let explored: string[]
  let destination_city: CityEntity | null
  let movementCreate: MockInstance
  let scheduleTroopMovementFinish: MockInstance
  let getMovementCapacity: MockInstance

  beforeEach(() => {
    explored = [
      cellAt(destination).id,
      cellAt(origin).id 
    ]
    destination_city = null
    movementCreate = vi.fn().mockResolvedValue(undefined)
    scheduleTroopMovementFinish = vi.fn().mockResolvedValue('job-id')
    vi.spyOn(AppService, 'getTacticalPropulsionLevel').mockResolvedValue(0)
    vi.spyOn(AppService, 'getLogisticsModifier').mockResolvedValue({
      transport_capacity: 1,
      non_combat_speed: 1
    })
    getMovementCapacity = vi.spyOn(AppService, 'getMovementCapacity').mockResolvedValue({
      used: 0,
      limit: 5
    })

    vi.spyOn(Factory, 'getRepository').mockReturnValue({
      cell: { getCell: vi.fn(async ({ coordinates }: { coordinates: { x: number, y: number } }) => cellAt(coordinates)) },
      city: { searchByCell: vi.fn(async ({ cell_id }: { cell_id: string }) => cell_id === cellAt(destination).id ? destination_city : null) },
      outpost: { searchByCell: vi.fn().mockResolvedValue(null) },
      exploration: {
        get: vi.fn(async () => ExplorationEntity.create({
          id: 'exploration-id',
          player_id,
          cell_ids: explored
        })),
      },
      troop: {
        listInCell: vi.fn().mockResolvedValue([
          stack(TroopCode.LIGHT_TRANSPORTER, 3),
          stack(TroopCode.RECYCLER, 10),
          stack(TroopCode.LEGIONNAIRE, 5),
          stack(TroopCode.EXPLORER, 2),
        ]),
        create: vi.fn().mockResolvedValue(undefined),
        updateOne: vi.fn().mockResolvedValue(undefined),
      },
      movement: { create: movementCreate },
      exchange: { listReservedInCell: vi.fn().mockResolvedValue([]) },
    } as unknown as Repository)
    vi.spyOn(Factory, 'getJobQueue').mockReturnValue({ scheduleTroopMovementFinish } as unknown as JobQueue)
    vi.spyOn(Factory, 'getEventBus').mockReturnValue({ emit: vi.fn() } as never)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  const collect = (params: Partial<Parameters<typeof createTroopMovement>[0]> = {}) => createTroopMovement({
    player_id,
    origin,
    destination,
    action: MovementAction.COLLECT,
    move_troops: [
      {
        code: TroopCode.LIGHT_TRANSPORTER,
        count: 2
      },
      {
        code: TroopCode.RECYCLER,
        count: 5
      },
    ],
    ...params,
  })

  it('refuses an unexplored destination', async () => {
    explored = []
    await assert.rejects(() => collect(), { message: WreckageError.CELL_NOT_EXPLORED })
  })

  it('refuses combat and scout units', async () => {
    for (const code of [
      TroopCode.LEGIONNAIRE,
      TroopCode.EXPLORER
    ]) {
      await assert.rejects(() => collect({
        move_troops: [
          {
            code: TroopCode.LIGHT_TRANSPORTER,
            count: 1
          },
          {
            code,
            count: 1
          },
        ]
      }), { message: WreckageError.COLLECTOR_ONLY })
    }
    await assert.rejects(() => collect({ move_troops: [] }), { message: WreckageError.COLLECTOR_ONLY })
  })

  it('refuses cargo', async () => {
    await assert.rejects(() => collect({
      resources: {
        plastic: 10,
        mushroom: 0,
        plasma: 0,
        water: 0
      }
    }), { message: TroopError.TRANSPORT_RESOURCES_NOT_ALLOWED })
  })

  it('is checked against the movement cap', async () => {
    getMovementCapacity.mockResolvedValue({
      used: 5,
      limit: 5
    })
    await assert.rejects(() => collect(), { message: TroopError.MOVEMENT_LIMIT_REACHED })
  })

  it('accepts a blind pickup on an enemy settlement cell, as an outgoing movement', async () => {
    destination_city = CityEntity.create({
      id: 'enemy-city',
      player_id: 'enemy',
      name: 'Ennemie',
      cell_id: cellAt(destination).id,
    })

    await collect()

    const movement = movementCreate.mock.calls[0][0] as MovementEntity
    assert.strictEqual(movement.action, MovementAction.COLLECT)
    assert.strictEqual(movement.getKind(), MovementKind.OUTGOING)
    assert.strictEqual(scheduleTroopMovementFinish.mock.calls.length, 1)
  })

  it('takes 300 s for a local pickup on the origin cell', async () => {
    const started = Date.now()
    await collect({ destination: origin })

    const { execute_at } = scheduleTroopMovementFinish.mock.calls[0][0] as { execute_at: number }
    const expected = scaleGameDurationMs(300_000)
    assert.ok(execute_at - started >= expected - 50 && execute_at - started <= expected + 1_000)
  })
})
