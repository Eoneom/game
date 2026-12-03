import type { MockInstance } from 'vitest'
import assert from 'assert'
import { finishTroopExploreMovement } from '#app/command/troop/movement/finish/explore'
import { AppService } from '#app/service'
import { Factory } from '#adapter/factory'
import { JobQueue } from '#app/port/job-queue'
import { Repository } from '#app/port/repository/generic'
import { TroopCode } from '#core/troop/constant/code'
import { MovementAction } from '#core/troop/constant/movement-action'
import { MovementKind } from '#core/troop/constant/movement-kind'
import { TroopError } from '#core/troop/error'
import { MovementEntity } from '#core/troop/movement/entity'
import { now } from '#shared/time'
import { TroopEntity } from '#core/troop/entity'
import { TechnologyCode } from '#core/technology/constant/code'
import { id } from '#shared/identification'
import { testWreckageRepositories } from '#app/test-support/wreckage'
import { spyObjectiveRecorder } from '#app/test-support/objective-recorder'
import { emptyExplorationRepositories } from '#app/test-support/exploration'

describe('finishTroopExploreMovement', () => {
  const player_id = id()
  const other_player_id = id()
  const movement_id = id()
  const troop_id = id()
  const already_explored_cell_id = id()
  const cell_id = id()
  const city_cell_id = id()
  const arrived_at = now() - 5000
  let movement: MovementEntity
  let troop: TroopEntity
  let movementDelete: MockInstance
  let movementCreate: MockInstance
  let troopUpdateOne: MockInstance
  let reportCreate: MockInstance
  let scheduleTroopMovementFinish: MockInstance
  let repository: Pick<Repository, 'troop' | 'movement' | 'report' | 'cell' | 'player' | 'cell_wreckage' | 'wreckage_knowledge'>
  let wreck: ReturnType<typeof testWreckageRepositories>

  beforeEach(() => {
    vi.spyOn(AppService, 'getTacticalPropulsionLevel').mockResolvedValue(0)
    vi.spyOn(AppService, 'getLogisticsModifier').mockResolvedValue({
      transport_capacity: 1,
      non_combat_speed: 1
    })
    movement = MovementEntity.create({
      id: movement_id,
      player_id,
      action: MovementAction.EXPLORE,
      origin: {
        x: 2,
        y: 3 
      },
      destination: {
        x: 5,
        y: 6 
      } 
    })

    troop = TroopEntity.create({
      id: troop_id,
      code: TroopCode.EXPLORER,
      player_id,
      cell_id: city_cell_id,
      count: 1,
      movement_id: null 
    })

    movementDelete = vi.fn().mockResolvedValue(undefined)
    movementCreate = vi.fn().mockResolvedValue(undefined)
    troopUpdateOne = vi.fn().mockResolvedValue(undefined)
    reportCreate = vi.fn().mockResolvedValue(undefined)
    scheduleTroopMovementFinish = vi.fn().mockResolvedValue('job-id')
    wreck = testWreckageRepositories([
      {
        cell_id,
        plastic: 4500,
        mushroom: 1500,
        plasma: 600,
        visible: false,
        world_event_id: null,
      },
      {
        cell_id: already_explored_cell_id,
        plastic: 100,
        mushroom: 0,
        plasma: 0,
        visible: false,
        world_event_id: null,
      },
    ])

    repository = {
      ...emptyExplorationRepositories(),
      ...(wreck.repositories as unknown as Pick<Repository, 'cell_wreckage' | 'wreckage_knowledge'>),
      cell: { getCell: vi.fn().mockResolvedValue({ id: cell_id }) } as unknown as Repository['cell'],
      player: {
        get: vi.fn(async (player: string) => ({
          id: player,
          system_controlled: false,
          faction_code: 'the_confederation',
        })),
        listByIds: vi.fn(async (ids: string[]) => ids.map(player => ({
          id: player,
          system_controlled: false,
        }))),
      } as unknown as Repository['player'],
      troop: {
        listByMovement: vi.fn().mockResolvedValue([ troop ]),
        updateOne: troopUpdateOne 
      } as unknown as Repository['troop'],
      movement: {
        getById: vi.fn().mockResolvedValue(movement),
        delete: movementDelete,
        create: movementCreate 
      } as unknown as Repository['movement'],
      report: { create: reportCreate } as unknown as Repository['report'] 
    }

    vi.spyOn(Factory, 'getRepository').mockReturnValue(repository as unknown as Repository)
    vi.spyOn(Factory, 'getJobQueue').mockReturnValue({ scheduleTroopMovementFinish } as unknown as JobQueue)
    vi.spyOn(AppService, 'getTechnologyLevels').mockResolvedValue({ [TechnologyCode.ESPIONAGE]: 0 } as never)
    // No trouvaille in these cases (slice 049 rolls 12 %).
    Factory.setRandomSource({
      next: () => 0.99,
      int: min => min,
      seed: () => 1,
    })
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('should prevent a player for finishing a movement of another player', async () => {
    repository.movement.getById = vi.fn().mockResolvedValue(MovementEntity.create({
      ...movement,
      player_id: other_player_id 
    }))

    await assert.rejects(
      () => finishTroopExploreMovement({
        player_id,
        movement_id,
        arrived_at 
      }),
      new RegExp(TroopError.MOVEMENT_NOT_OWNER)
    )
  })

  it('maps the destination and the scout disc of radius 1 around it (slice 064)', async () => {
    const reveal = vi.spyOn(Factory.getFogPort(), 'reveal')
    await finishTroopExploreMovement({
      player_id,
      movement_id,
      arrived_at 
    })

    expect(reveal).toHaveBeenCalledTimes(1)
    const [ args ] = reveal.mock.calls[0]
    expect(args.source).toBe('explore')
    const cells = new Set(args.cells.map(cell => `${cell.x}:${cell.y}`))
    expect([ ...cells ].sort()).toEqual([
      '4:6',
      '5:5',
      '5:6',
      '5:7',
      '6:6',
    ])
  })

  it('maps the destination alone without a scout (slice 064)', async () => {
    repository.troop.listByMovement = vi.fn().mockResolvedValue([
      TroopEntity.create({
        ...troop,
        code: TroopCode.LEGIONNAIRE,
      }),
    ])
    const reveal = vi.spyOn(Factory.getFogPort(), 'reveal')
    await finishTroopExploreMovement({
      player_id,
      movement_id,
      arrived_at 
    })

    expect(reveal.mock.calls[0][0].cells).toEqual([
      {
        x: 5,
        y: 6,
      },
      {
        x: 5,
        y: 6,
      },
    ])
  })

  it('stays in reconnaissance when the fog keeps the scouts on the cell (slice 064)', async () => {
    vi.spyOn(Factory.getFogPort(), 'stay').mockResolvedValue({ id: 'post-1' } as never)
    const save_map = vi.spyOn(Factory.getFogPort(), 'saveReportMap')
    await finishTroopExploreMovement({
      player_id,
      movement_id,
      arrived_at 
    })

    expect(movementCreate).not.toHaveBeenCalled()
    expect(save_map.mock.calls[0][0].map.outcome).toBe('reconnaissance')
  })

  it('should send the troop back to base at the origin', async () => {
    await finishTroopExploreMovement({
      player_id,
      movement_id,
      arrived_at 
    })

    const movement_to_create = movementCreate.mock.calls[0][0]
    assert.strictEqual(movementDelete.mock.calls[0][0], movement.id)
    assert.strictEqual(movement_to_create.action, MovementAction.BASE)
    assert.strictEqual(movement_to_create.getKind(), MovementKind.RETURN)
    const troops_updated = troopUpdateOne.mock.calls.map(([ t ]) => t)
    assert.strictEqual(troops_updated.length, 1)
    assert.strictEqual(troops_updated[0].movement_id, movement_to_create.id)

    assert.strictEqual(scheduleTroopMovementFinish.mock.calls.length, 1)
    const scheduled = scheduleTroopMovementFinish.mock.calls[0][0]
    assert.strictEqual(scheduled.movement_id, movement_to_create.id)
    assert.ok(scheduled.execute_at > arrived_at)
  })

  it('should send the troop back even when the player is at the movement limit', async () => {
    const getMovementCapacity = vi.spyOn(AppService, 'getMovementCapacity').mockResolvedValue({
      used: 5,
      limit: 5
    })

    await finishTroopExploreMovement({
      player_id,
      movement_id,
      arrived_at
    })

    assert.strictEqual(movementCreate.mock.calls.length, 1)
    assert.strictEqual(getMovementCapacity.mock.calls.length, 0)
  })

  it('should create a report describing the explored cell', async () => {
    await finishTroopExploreMovement({
      player_id,
      movement_id,
      arrived_at 
    })

    const report = reportCreate.mock.calls[0][0]
    assert.strictEqual(report.troops.length, 1)
    assert.strictEqual(report.was_read, false)
    assert.strictEqual(report.troops[0].code, TroopCode.EXPLORER)
    assert.strictEqual(report.recorded_at, arrived_at)
  })

  describe('wreckage (slice 048)', () => {
    it('puts the wreckage seen on the destination in the report resources', async () => {
      await finishTroopExploreMovement({
        player_id,
        movement_id,
        arrived_at 
      })

      const report = reportCreate.mock.calls[0][0]
      assert.deepStrictEqual(report.resources, {
        plastic: 4500,
        mushroom: 1500,
        plasma: 600,
        water: 0,
      })
    })

    it('writes the explorer record for the destination cell only', async () => {
      await finishTroopExploreMovement({
        player_id,
        movement_id,
        arrived_at 
      })

      assert.deepStrictEqual([ ...wreck.knowledge.keys() ], [ `${player_id}:${cell_id}` ])
      assert.deepStrictEqual(wreck.knowledge.get(`${player_id}:${cell_id}`), {
        player_id,
        cell_id,
        plastic: 4500,
        mushroom: 1500,
        plasma: 600,
        seen_at: arrived_at,
        source: 'exploration',
      })
    })

    it('deletes the record when the explorer finds the cell empty', async () => {
      wreck.storage.delete(cell_id)
      wreck.knowledge.set(`${player_id}:${cell_id}`, {
        player_id,
        cell_id,
        plastic: 10,
        mushroom: 0,
        plasma: 0,
        seen_at: 1,
        source: 'spy',
      })

      await finishTroopExploreMovement({
        player_id,
        movement_id,
        arrived_at 
      })

      assert.strictEqual(wreck.knowledge.size, 0)
      assert.deepStrictEqual(reportCreate.mock.calls[0][0].resources, {
        plastic: 0,
        mushroom: 0,
        plasma: 0,
        water: 0,
      })
    })
  })

  it('counts explorations_finished on the outbound arrival (slice 052)', async () => {
    const recorder = spyObjectiveRecorder()
    await finishTroopExploreMovement({
      player_id,
      movement_id,
      arrived_at
    })
    expect(recorder.count.mock.calls).toEqual([
      [
        {
          player_id,
          counter: 'explorations_finished'
        }
      ]
    ])
  })
})
