import type { MockInstance } from 'vitest'
import { reorderDefenseBuildQueue } from '#app/command/defense/reorder-queue'
import { Factory } from '#adapter/factory'
import { Repository } from '#app/port/repository/generic'
import { CityEntity } from '#core/city/entity'
import { CityError } from '#core/city/error'
import { DefenseCode } from '#core/defense/constant/code'
import { DefenseError } from '#core/defense/error'
import { DefenseBuildQueueEntity } from '#core/defense/build-queue-entity'
import assert from 'assert'
import { id } from '#shared/identification'

describe('reorderDefenseBuildQueue', () => {
  const player_id = id()
  let city: CityEntity
  let first: DefenseBuildQueueEntity
  let second: DefenseBuildQueueEntity
  let third: DefenseBuildQueueEntity
  let queueUpdateOne: MockInstance

  const queued = (defense_code: DefenseCode, count: number, created_at: number) => DefenseBuildQueueEntity.create({
    id: id(),
    player_id,
    city_id: city.id,
    defense_code,
    count,
    created_at
  })

  beforeEach(() => {
    city = CityEntity.initCity({
      name: 'dummy',
      player_id,
      cell_id: id()
    })
    first = queued(DefenseCode.RAMPART, 5, 1000)
    second = queued(DefenseCode.TURRET, 3, 2000)
    third = queued(DefenseCode.RAMPART, 2, 3000)
    queueUpdateOne = vi.fn().mockResolvedValue(undefined)

    vi.spyOn(Factory, 'getRepository').mockReturnValue({
      city: { get: vi.fn().mockResolvedValue(city) },
      defense_build_queue: {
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
    await reorderDefenseBuildQueue({
      player_id,
      city_id: city.id,
      queue_item_ids: [
        third.id,
        second.id,
        first.id
      ]
    })

    const updated = queueUpdateOne.mock.calls.map(([ entity ]) => entity as DefenseBuildQueueEntity)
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
      () => reorderDefenseBuildQueue({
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
      () => reorderDefenseBuildQueue({
        player_id,
        city_id: city.id,
        queue_item_ids: [
          second.id,
          first.id
        ]
      }),
      new RegExp(DefenseError.QUEUE_MISMATCH)
    )
    await assert.rejects(
      () => reorderDefenseBuildQueue({
        player_id,
        city_id: city.id,
        queue_item_ids: [
          id(),
          first.id,
          second.id,
          third.id
        ]
      }),
      new RegExp(DefenseError.QUEUE_MISMATCH)
    )
    assert.strictEqual(queueUpdateOne.mock.calls.length, 0)
  })
})
