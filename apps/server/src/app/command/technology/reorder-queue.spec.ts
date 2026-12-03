import type { MockInstance } from 'vitest'
import { reorderTechnologyResearchQueue } from '#app/command/technology/reorder-queue'
import { Factory } from '#adapter/factory'
import { Repository } from '#app/port/repository/generic'
import { TechnologyCode } from '#core/technology/constant/code'
import { TechnologyError } from '#core/technology/error'
import { TechnologyResearchQueueEntity } from '#core/technology/research-queue-entity'
import assert from 'assert'
import { id } from '#shared/identification'

describe('reorderTechnologyResearchQueue', () => {
  const player_id = id()
  const city_id = id()
  let architecture_first: TechnologyResearchQueueEntity
  let alloys: TechnologyResearchQueueEntity
  let architecture_second: TechnologyResearchQueueEntity
  let listByPlayer: MockInstance
  let queueUpdateOne: MockInstance

  const queued = (technology_code: TechnologyCode, created_at: number) => TechnologyResearchQueueEntity.create({
    id: id(),
    player_id,
    city_id,
    technology_code,
    created_at
  })

  beforeEach(() => {
    architecture_first = queued(TechnologyCode.ARCHITECTURE, 1000)
    alloys = queued(TechnologyCode.BALLISTIC_ALLOYS, 2000)
    architecture_second = queued(TechnologyCode.ARCHITECTURE, 3000)
    listByPlayer = vi.fn().mockImplementation(({ player_id: owner }: { player_id: string }) => Promise.resolve(owner === player_id ? [
      architecture_first,
      alloys,
      architecture_second
    ] : []))
    queueUpdateOne = vi.fn().mockResolvedValue(undefined)

    vi.spyOn(Factory, 'getRepository').mockReturnValue({
      technology_research_queue: {
        listByPlayer,
        updateOne: queueUpdateOne
      }
    } as unknown as Repository)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('moves a waiting research ahead, keeping its city', async () => {
    await reorderTechnologyResearchQueue({
      player_id,
      queue_item_ids: [
        alloys.id,
        architecture_first.id,
        architecture_second.id
      ]
    })

    const updated = queueUpdateOne.mock.calls.map(([ entity ]) => entity as TechnologyResearchQueueEntity)
    assert.deepStrictEqual(
      updated.map(entity => [
        entity.id,
        entity.city_id,
        entity.created_at
      ]),
      [
        [
          alloys.id,
          city_id,
          1000
        ],
        [
          architecture_first.id,
          city_id,
          2000
        ]
      ]
    )
  })

  it('rejects another player: their list does not hold these rows', async () => {
    await assert.rejects(
      () => reorderTechnologyResearchQueue({
        player_id: id(),
        queue_item_ids: [
          alloys.id,
          architecture_first.id,
          architecture_second.id
        ]
      }),
      new RegExp(TechnologyError.QUEUE_MISMATCH)
    )
    assert.strictEqual(queueUpdateOne.mock.calls.length, 0)
  })

  it('rejects a stale list', async () => {
    await assert.rejects(
      () => reorderTechnologyResearchQueue({
        player_id,
        queue_item_ids: [
          alloys.id,
          architecture_first.id
        ]
      }),
      new RegExp(TechnologyError.QUEUE_MISMATCH)
    )
  })

  it('keeps two researches of the same technology in their order', async () => {
    await assert.rejects(
      () => reorderTechnologyResearchQueue({
        player_id,
        queue_item_ids: [
          architecture_second.id,
          alloys.id,
          architecture_first.id
        ]
      }),
      new RegExp(TechnologyError.QUEUE_ORDER_INVALID)
    )
    assert.strictEqual(queueUpdateOne.mock.calls.length, 0)
  })
})
