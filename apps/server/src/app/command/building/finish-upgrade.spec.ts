import type { MockInstance } from 'vitest'
import { finishBuildingUpgrade } from '#app/command/building/finish-upgrade'
import {
  testResourceStock, testCityCell
} from '../../test-support/resource-stock'
import { Factory } from '#app/factory'
import { JobQueue } from '#app/port/job-queue'
import { Repository } from '#app/port/repository/generic'
import { BuildingCode } from '#core/building/constant/code'
import { BuildingEntity } from '#core/building/entity'
import { BuildingUpgradeQueueEntity } from '#core/building/upgrade-queue-entity'
import { CityEntity } from '#core/city/entity'
import { CityError } from '#core/city/error'
import { AppEvent } from '#core/events'
import { AppEventBus } from '#app/event-bus'
import { PricingService } from '#core/pricing/service'
import { TechnologyCode } from '#core/technology/constant/code'
import { TechnologyEntity } from '#core/technology/entity'
import assert from 'assert'
import { id } from '#shared/identification'
import { now } from '#shared/time'
import { spyObjectiveRecorder } from '#app/test-support/objective-recorder'

describe('finishBuildingUpgrade', () => {
  const player_id = id()
  const other_player_id = id()
  const upgraded_at = 1_700_000_000_000
  let city: CityEntity
  let city_cell: ReturnType<typeof testCityCell>
  let building_to_finish: BuildingEntity
  let next_building: BuildingEntity
  let architecture: TechnologyEntity
  let stock: ReturnType<typeof testResourceStock>
  let buildingUpdateOne: MockInstance
  let stockUpdateOne: MockInstance
  let scheduleBuildingUpgradeFinish: MockInstance
  let queueListByCity: MockInstance
  let queueDelete: MockInstance
  let emit: MockInstance
  let repository: Pick<
    Repository,
    'building' | 'city' | 'cell' | 'resource_stock' | 'technology' | 'building_upgrade_queue'
  >

  beforeEach(() => {
    city_cell = testCityCell({ cell_id: id() })
    city = CityEntity.initCity({
      name: 'dummy',
      player_id,
      cell_id: city_cell.id
    })
    building_to_finish = BuildingEntity.create({
      id: id(),
      level: 0,
      code: BuildingCode.MUSHROOM_FARM,
      city_id: city.id
    })
    next_building = BuildingEntity.create({
      id: id(),
      level: 0,
      code: BuildingCode.RECYCLING_PLANT,
      city_id: city.id
    })
    architecture = TechnologyEntity.create({
      id: id(),
      code: TechnologyCode.ARCHITECTURE,
      player_id,
      level: 0
    })
    stock = testResourceStock({
      cell_id: city_cell.id,
      plastic: 30000,
      mushroom: 30000,
      plasma: 0
    })

    buildingUpdateOne = vi.fn().mockResolvedValue(undefined)
    stockUpdateOne = vi.fn().mockResolvedValue(undefined)
    scheduleBuildingUpgradeFinish = vi.fn().mockResolvedValue('job-id')
    queueListByCity = vi.fn().mockResolvedValue([])
    queueDelete = vi.fn().mockResolvedValue(undefined)
    emit = vi.fn()

    repository = {
      building: {
        getById: vi.fn().mockResolvedValue(building_to_finish),
        updateOne: buildingUpdateOne,
        get: vi.fn().mockImplementation(async ({ code }: { code: BuildingCode }) => {
          if (code === BuildingCode.RECYCLING_PLANT) {
            return next_building
          }
          if (code === BuildingCode.CLONING_FACTORY) {
            return BuildingEntity.create({
              id: id(),
              level: 0,
              code: BuildingCode.CLONING_FACTORY,
              city_id: city.id
            })
          }
          return next_building
        }),
        getTotalLevels: vi.fn().mockResolvedValue(1),
        list: vi.fn().mockResolvedValue([])
      } as unknown as Repository['building'],
      city: { get: vi.fn().mockResolvedValue(city) } as unknown as Repository['city'],
      cell: {
        getById: vi.fn().mockResolvedValue(city_cell)
      } as unknown as Repository['cell'],
      resource_stock: {
        getByCellId: vi.fn().mockResolvedValue(stock),
        updateOne: stockUpdateOne
      } as unknown as Repository['resource_stock'],
      technology: {
        get: vi.fn().mockResolvedValue(architecture),
        list: vi.fn().mockResolvedValue([
          TechnologyEntity.create({
            id: id(),
            code: TechnologyCode.ARCHITECTURE,
            player_id,
            level: 2
          })
        ])
      } as unknown as Repository['technology'],
      building_upgrade_queue: {
        listByCity: queueListByCity,
        delete: queueDelete
      } as unknown as Repository['building_upgrade_queue']
    }

    vi.spyOn(Factory, 'getRepository').mockReturnValue(repository as unknown as Repository)
    vi.spyOn(Factory, 'getEventBus').mockReturnValue({ emit } as unknown as AppEventBus)
    vi.spyOn(Factory, 'getJobQueue').mockReturnValue({
      scheduleBuildingUpgradeFinish,
      getPendingBuildingUpgrade: vi.fn().mockResolvedValue(null)
    } as unknown as JobQueue)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('should prevent a player to upgrade building in another player city', async () => {
    await assert.rejects(
      () => finishBuildingUpgrade({
        city_id: city.id,
        player_id: other_player_id,
        building_id: building_to_finish.id,
        level: 0,
        upgraded_at
      }),
      new RegExp(CityError.NOT_OWNER)
    )
  })

  it('should not update when building level does not match the job', async () => {
    const result = await finishBuildingUpgrade({
      city_id: city.id,
      player_id,
      building_id: building_to_finish.id,
      level: 1,
      upgraded_at
    })

    assert.ok(result === null)
    assert.strictEqual(buildingUpdateOne.mock.calls.length, 0)
  })

  it('should finish the building upgrade', async () => {
    const result = await finishBuildingUpgrade({
      city_id: city.id,
      player_id,
      building_id: building_to_finish.id,
      level: 0,
      upgraded_at
    })

    const updated_building = buildingUpdateOne.mock.calls[0][0]
    assert.ok(updated_building)
    assert.strictEqual(updated_building.level, 1)
    assert.ok(result)
    assert.strictEqual(result?.code, BuildingCode.MUSHROOM_FARM)
    assert.strictEqual(result?.upgraded_at, upgraded_at)
    assert.deepStrictEqual(emit.mock.calls[0], [
      AppEvent.BuildingUpgradeFinished,
      {
        city_id: city.id,
        player_id
      }
    ])
  })

  it('should start the next queued upgrade when it can start', async () => {
    const queued = BuildingUpgradeQueueEntity.create({
      id: id(),
      city_id: city.id,
      building_code: BuildingCode.RECYCLING_PLANT,
      created_at: now()
    })
    queueListByCity
      .mockResolvedValueOnce([ queued ])
      .mockResolvedValueOnce([])

    await finishBuildingUpgrade({
      city_id: city.id,
      player_id,
      building_id: building_to_finish.id,
      level: 0,
      upgraded_at
    })

    const { duration } = PricingService.getBuildingLevelCost({
      level: next_building.level + 1,
      code: next_building.code,
      architecture_level: architecture.level
    })

    assert.strictEqual(scheduleBuildingUpgradeFinish.mock.calls.length, 1)
    const scheduled = scheduleBuildingUpgradeFinish.mock.calls[0][0]
    assert.strictEqual(scheduled.building_id, next_building.id)
    assert.strictEqual(scheduled.execute_at, upgraded_at + duration * 1000)
    assert.strictEqual(queueDelete.mock.calls.length, 1)
    assert.strictEqual(queueDelete.mock.calls[0][0], queued.id)
    assert.strictEqual(stockUpdateOne.mock.calls.length, 1)
  })

  it('should start the next queued upgrade even while the finish job is still pending', async () => {
    const getPendingBuildingUpgrade = vi.fn().mockResolvedValue({
      player_id,
      city_id: city.id,
      building_id: building_to_finish.id,
      level: 0,
      execute_at: upgraded_at,
      job_id: 'active-finish-job'
    })
    vi.spyOn(Factory, 'getJobQueue').mockReturnValue({
      scheduleBuildingUpgradeFinish,
      getPendingBuildingUpgrade
    } as unknown as JobQueue)

    const queued = BuildingUpgradeQueueEntity.create({
      id: id(),
      city_id: city.id,
      building_code: BuildingCode.RECYCLING_PLANT,
      created_at: now()
    })
    queueListByCity
      .mockResolvedValueOnce([ queued ])
      .mockResolvedValueOnce([])

    await finishBuildingUpgrade({
      city_id: city.id,
      player_id,
      building_id: building_to_finish.id,
      level: 0,
      upgraded_at
    })

    assert.strictEqual(scheduleBuildingUpgradeFinish.mock.calls.length, 1)
    assert.strictEqual(scheduleBuildingUpgradeFinish.mock.calls[0][0].building_id, next_building.id)
    assert.strictEqual(queueDelete.mock.calls[0][0], queued.id)
    assert.strictEqual(buildingUpdateOne.mock.calls.length, 1)
  })

  it('should process the queue on level mismatch to recover stuck items', async () => {
    const queued = BuildingUpgradeQueueEntity.create({
      id: id(),
      city_id: city.id,
      building_code: BuildingCode.RECYCLING_PLANT,
      created_at: now()
    })
    queueListByCity
      .mockResolvedValueOnce([ queued ])
      .mockResolvedValueOnce([])

    const result = await finishBuildingUpgrade({
      city_id: city.id,
      player_id,
      building_id: building_to_finish.id,
      level: 1,
      upgraded_at
    })

    assert.ok(result === null)
    assert.strictEqual(buildingUpdateOne.mock.calls.length, 0)
    assert.strictEqual(scheduleBuildingUpgradeFinish.mock.calls.length, 1)
    assert.strictEqual(queueDelete.mock.calls[0][0], queued.id)
  })

  it('should drop queued upgrades that cannot start and try the next', async () => {
    const failing = BuildingUpgradeQueueEntity.create({
      id: id(),
      city_id: city.id,
      building_code: BuildingCode.CLONING_FACTORY,
      created_at: now()
    })
    const succeeding = BuildingUpgradeQueueEntity.create({
      id: id(),
      city_id: city.id,
      building_code: BuildingCode.RECYCLING_PLANT,
      created_at: now() + 1
    })

    // Cloning factory needs Architecture >= 2; list returns empty so requirements fail
    repository.technology.list = vi.fn().mockResolvedValue([])

    queueListByCity
      .mockResolvedValueOnce([ failing, succeeding ])
      .mockResolvedValueOnce([ succeeding ])
      .mockResolvedValueOnce([])

    await finishBuildingUpgrade({
      city_id: city.id,
      player_id,
      building_id: building_to_finish.id,
      level: 0,
      upgraded_at
    })

    assert.deepStrictEqual(queueDelete.mock.calls.map(call => call[0]), [
      failing.id,
      succeeding.id
    ])
    assert.strictEqual(scheduleBuildingUpgradeFinish.mock.calls.length, 1)
    assert.strictEqual(scheduleBuildingUpgradeFinish.mock.calls[0][0].building_id, next_building.id)
  })

  describe('Agrandissement ahead of a queue row skipped for space (slice 074)', () => {
    let extension: BuildingEntity
    let queued: BuildingUpgradeQueueEntity

    beforeEach(() => {
      extension = BuildingEntity.create({
        id: id(),
        level: 0,
        code: BuildingCode.CITY_EXTENSION,
        city_id: city.id
      })
      building_to_finish = extension
      repository.building.getById = vi.fn().mockResolvedValue(extension)
      // A full city: 150 levels inside the cap, the Agrandissement left out.
      repository.building.getTotalLevels = vi.fn().mockResolvedValue(150)
      queued = BuildingUpgradeQueueEntity.create({
        id: id(),
        city_id: city.id,
        building_code: BuildingCode.RECYCLING_PLANT,
        created_at: now()
      })
      queueListByCity
        .mockResolvedValueOnce([ queued ])
        .mockResolvedValueOnce([])
    })

    it('starts the queued building once the finished level raises the cap to 200', async () => {
      let finished = extension
      buildingUpdateOne.mockImplementation(async (building: BuildingEntity) => {
        finished = building
      })
      repository.building.list = vi.fn().mockImplementation(async () => [ finished ])

      await finishBuildingUpgrade({
        city_id: city.id,
        player_id,
        building_id: extension.id,
        level: 0,
        upgraded_at
      })

      assert.strictEqual(finished.level, 1)
      assert.strictEqual(scheduleBuildingUpgradeFinish.mock.calls.length, 1)
      assert.strictEqual(scheduleBuildingUpgradeFinish.mock.calls[0][0].building_id, next_building.id)
      assert.strictEqual(queueDelete.mock.calls[0][0], queued.id)
    })

    it('drops the row for space while the cap is still 150', async () => {
      repository.building.list = vi.fn().mockResolvedValue([ extension ])

      await finishBuildingUpgrade({
        city_id: city.id,
        player_id,
        building_id: extension.id,
        level: 0,
        upgraded_at
      })

      assert.strictEqual(scheduleBuildingUpgradeFinish.mock.calls.length, 0)
      assert.ok(emit.mock.calls.some(([ event, payload ]) => event === AppEvent.BuildingQueueItemDropped && payload.error_code === CityError.NOT_ENOUGH_SPACE))
    })
  })

  it('counts buildings_finished once per finished level, not on the already-finished branch (slice 052)', async () => {
    const recorder = spyObjectiveRecorder()
    await finishBuildingUpgrade({
      city_id: city.id,
      player_id,
      building_id: building_to_finish.id,
      level: 1,
      upgraded_at
    })
    assert.strictEqual(recorder.count.mock.calls.length, 0)

    await finishBuildingUpgrade({
      city_id: city.id,
      player_id,
      building_id: building_to_finish.id,
      level: 0,
      upgraded_at
    })
    assert.deepStrictEqual(recorder.count.mock.calls, [
      [
        {
          player_id,
          counter: 'buildings_finished'
        }
      ]
    ])
  })
})
