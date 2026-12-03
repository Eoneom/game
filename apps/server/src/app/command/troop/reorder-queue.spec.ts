import type { MockInstance } from 'vitest'
import { reorderTroopRecruitQueue } from '#app/command/troop/reorder-queue'
import { Factory } from '#adapter/factory'
import { Repository } from '#app/port/repository/generic'
import { CityEntity } from '#core/city/entity'
import { CityError } from '#core/city/error'
import { TroopCode } from '#core/troop/constant/code'
import { TroopError } from '#core/troop/error'
import { TroopRecruitQueueEntity } from '#core/troop/recruit-queue-entity'
import assert from 'assert'
import { id } from '#shared/identification'

describe('reorderTroopRecruitQueue', () => {
  const player_id = id()
  let city: CityEntity
  let first: TroopRecruitQueueEntity
  let second: TroopRecruitQueueEntity
  let third: TroopRecruitQueueEntity
  let queueUpdateOne: MockInstance

  const queued = (troop_code: TroopCode, count: number, created_at: number) => TroopRecruitQueueEntity.create({
    id: id(),
    player_id,
    city_id: city.id,
    troop_code,
    count,
    created_at
  })

  beforeEach(() => {
    city = CityEntity.initCity({
      name: 'dummy',
      player_id,
      cell_id: id()
    })
    first = queued(TroopCode.FARMER, 5, 1000)
    second = queued(TroopCode.RECYCLER, 3, 2000)
    third = queued(TroopCode.FARMER, 2, 3000)
    queueUpdateOne = vi.fn().mockResolvedValue(undefined)

    vi.spyOn(Factory, 'getRepository').mockReturnValue({
      city: { get: vi.fn().mockResolvedValue(city) },
      troop_recruit_queue: {
        listByCity: vi.fn().mockResolvedValue([
          first,
          second,
          third
        ]),
        updateOne: queueUpdateOne
      }
    } as unknown as Repository)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('reorders waiting batches, same code included, keeping their counts', async () => {
    await reorderTroopRecruitQueue({
      player_id,
      city_id: city.id,
      queue_item_ids: [
        third.id,
        second.id,
        first.id
      ]
    })

    const updated = queueUpdateOne.mock.calls.map(([ entity ]) => entity as TroopRecruitQueueEntity)
    assert.deepStrictEqual(
      updated.map(entity => [
        entity.id,
        entity.count,
        entity.created_at
      ]),
      [
        [
          third.id,
          2,
          1000
        ],
        [
          first.id,
          5,
          3000
        ]
      ]
    )
  })

  it('rejects another player', async () => {
    await assert.rejects(
      () => reorderTroopRecruitQueue({
        player_id: id(),
        city_id: city.id,
        queue_item_ids: [
          third.id,
          second.id,
          first.id
        ]
      }),
      new RegExp(CityError.NOT_OWNER)
    )
    assert.strictEqual(queueUpdateOne.mock.calls.length, 0)
  })

  it('rejects a stale list or the batch in progress', async () => {
    await assert.rejects(
      () => reorderTroopRecruitQueue({
        player_id,
        city_id: city.id,
        queue_item_ids: [
          second.id,
          first.id
        ]
      }),
      new RegExp(TroopError.QUEUE_MISMATCH)
    )
    await assert.rejects(
      () => reorderTroopRecruitQueue({
        player_id,
        city_id: city.id,
        queue_item_ids: [
          id(),
          first.id,
          second.id,
          third.id
        ]
      }),
      new RegExp(TroopError.QUEUE_MISMATCH)
    )
    assert.strictEqual(queueUpdateOne.mock.calls.length, 0)
  })
})
