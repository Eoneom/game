import type { MockInstance } from 'vitest'
import { reorderBuildingUpgradeQueue } from '#app/command/building/reorder-queue'
import { Factory } from '#adapter/factory'
import { Repository } from '#app/port/repository/generic'
import { BuildingCode } from '#core/building/constant/code'
import { BuildingError } from '#core/building/error'
import { BuildingUpgradeQueueEntity } from '#core/building/upgrade-queue-entity'
import { CityEntity } from '#core/city/entity'
import { CityError } from '#core/city/error'
import assert from 'assert'
import { id } from '#shared/identification'

describe('reorderBuildingUpgradeQueue', () => {
  const player_id = id()
  const other_player_id = id()
  let city: CityEntity
  let farm_first: BuildingUpgradeQueueEntity
  let mine: BuildingUpgradeQueueEntity
  let farm_second: BuildingUpgradeQueueEntity
  let queueUpdateOne: MockInstance
  let repository: Pick<Repository, 'city' | 'building_upgrade_queue'>

  const queued = (building_code: BuildingCode, created_at: number) => BuildingUpgradeQueueEntity.create({
    id: id(),
    city_id: city.id,
    building_code,
    created_at
  })

  beforeEach(() => {
    city = CityEntity.initCity({
      name: 'dummy',
      player_id,
      cell_id: id()
    })
    farm_first = queued(BuildingCode.MUSHROOM_FARM, 1000)
    mine = queued(BuildingCode.RECYCLING_PLANT, 2000)
    farm_second = queued(BuildingCode.MUSHROOM_FARM, 3000)
    queueUpdateOne = vi.fn().mockResolvedValue(undefined)

    repository = {
      city: { get: vi.fn().mockResolvedValue(city) } as unknown as Repository['city'],
      building_upgrade_queue: {
        listByCity: vi.fn().mockResolvedValue([
          farm_first,
          mine,
          farm_second
        ]),
        updateOne: queueUpdateOne
      } as unknown as Repository['building_upgrade_queue']
    }

    vi.spyOn(Factory, 'getRepository').mockReturnValue(repository as unknown as Repository)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('moves a waiting upgrade ahead by swapping the order keys', async () => {
    await reorderBuildingUpgradeQueue({
      player_id,
      city_id: city.id,
      queue_item_ids: [
        mine.id,
        farm_first.id,
        farm_second.id
      ]
    })

    const updated = queueUpdateOne.mock.calls.map(([ entity ]) => entity as BuildingUpgradeQueueEntity)
    assert.deepStrictEqual(
      updated.map(entity => [
        entity.id,
        entity.building_code,
        entity.created_at
      ]),
      [
        [
          mine.id,
          BuildingCode.RECYCLING_PLANT,
          1000
        ],
        [
          farm_first.id,
          BuildingCode.MUSHROOM_FARM,
          2000
        ]
      ]
    )
  })

  it('rejects another player', async () => {
    await assert.rejects(
      () => reorderBuildingUpgradeQueue({
        player_id: other_player_id,
        city_id: city.id,
        queue_item_ids: [
          mine.id,
          farm_first.id,
          farm_second.id
        ]
      }),
      new RegExp(CityError.NOT_OWNER)
    )
    assert.strictEqual(queueUpdateOne.mock.calls.length, 0)
  })

  it('rejects a stale list (a row missing or unknown)', async () => {
    await assert.rejects(
      () => reorderBuildingUpgradeQueue({
        player_id,
        city_id: city.id,
        queue_item_ids: [
          mine.id,
          farm_first.id
        ]
      }),
      new RegExp(BuildingError.QUEUE_MISMATCH)
    )
    await assert.rejects(
      () => reorderBuildingUpgradeQueue({
        player_id,
        city_id: city.id,
        queue_item_ids: [
          mine.id,
          farm_first.id,
          id()
        ]
      }),
      new RegExp(BuildingError.QUEUE_MISMATCH)
    )
    assert.strictEqual(queueUpdateOne.mock.calls.length, 0)
  })

  it('never moves the active upgrade: it is not a waiting row', async () => {
    const active_job_id = id()
    await assert.rejects(
      () => reorderBuildingUpgradeQueue({
        player_id,
        city_id: city.id,
        queue_item_ids: [
          active_job_id,
          farm_first.id,
          mine.id,
          farm_second.id
        ]
      }),
      new RegExp(BuildingError.QUEUE_MISMATCH)
    )
  })

  it('keeps two upgrades of the same building in their order', async () => {
    await assert.rejects(
      () => reorderBuildingUpgradeQueue({
        player_id,
        city_id: city.id,
        queue_item_ids: [
          farm_second.id,
          mine.id,
          farm_first.id
        ]
      }),
      new RegExp(BuildingError.QUEUE_ORDER_INVALID)
    )
    assert.strictEqual(queueUpdateOne.mock.calls.length, 0)
  })
})
