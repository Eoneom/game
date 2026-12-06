import type { MockInstance } from 'vitest'
import assert from 'assert'
import { Factory } from '#app/factory'
import { Repository } from '#app/port/repository/generic'
import { outpostSetPermanent } from '#app/command/outpost/set-permanent'
import { OutpostType } from '#core/outpost/constant/type'
import { OutpostEntity } from '#core/outpost/entity'
import { OutpostError } from '#core/outpost/error'
import { ResourceStockEntity } from '#core/resources/resource-stock/entity'
import { id } from '#shared/identification'
import { spyObjectiveRecorder } from '#app/test-support/objective-recorder'

describe('outpostSetPermanent', () => {
  const outpost_id = id()
  const player_id = id()
  const other_player_id = id()
  const cell_id = id()

  let updateOne: MockInstance
  let getById: MockInstance
  let stockUpdateOne: MockInstance
  let listByCellIds: MockInstance
  let camp_stock: ResourceStockEntity
  let repository: Pick<Repository, 'outpost' | 'resource_stock'>

  beforeEach(() => {
    updateOne = vi.fn().mockResolvedValue(undefined)
    getById = vi.fn().mockResolvedValue(OutpostEntity.create({
      id: outpost_id,
      player_id,
      cell_id,
      type: OutpostType.TEMPORARY
    }))

    camp_stock = ResourceStockEntity.create({
      id: id(),
      cell_id,
      plastic: 542,
      mushroom: 1_562,
      plasma: 0,
      water: 0,
      last_plastic_gather: 1_000,
      last_mushroom_gather: 1_000,
      last_plasma_gather: 1_000,
      last_water_gather: 1_000
    })
    stockUpdateOne = vi.fn().mockResolvedValue(undefined)
    listByCellIds = vi.fn().mockResolvedValue([ camp_stock ])

    repository = {
      outpost: {
        getById,
        updateOne
      } as unknown as Repository['outpost'],
      resource_stock: {
        listByCellIds,
        updateOne: stockUpdateOne
      } as unknown as Repository['resource_stock']
    }

    vi.spyOn(Factory, 'getRepository').mockReturnValue(repository as unknown as Repository)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('should reject when player does not own outpost', async () => {
    getById.mockResolvedValue(OutpostEntity.create({
      id: outpost_id,
      player_id: other_player_id,
      cell_id,
      type: OutpostType.TEMPORARY
    }))

    await assert.rejects(
      () => outpostSetPermanent({
        outpost_id,
        player_id 
      }),
      new RegExp(OutpostError.NOT_OWNER)
    )
  })

  it('should update outpost type to permanent and ask for an objective evaluation (slice 052 Guide)', async () => {
    const recorder = spyObjectiveRecorder()
    await outpostSetPermanent({
      outpost_id,
      player_id 
    })

    assert.strictEqual(updateOne.mock.calls.length, 1)
    assert.strictEqual(updateOne.mock.calls[0][0].type, OutpostType.PERMANENT)
    expect(recorder.notify).toHaveBeenCalledWith({
      player_id,
      deltas: [],
    })
  })

  it('starts the stock\'s gathering clocks now, so the days spent as a camp are not credited (slice 006 gathering fix)', async () => {
    vi.useFakeTimers({ now: 5_000_000 })
    try {
      await outpostSetPermanent({
        outpost_id,
        player_id
      })
    } finally {
      vi.useRealTimers()
    }

    expect(listByCellIds).toHaveBeenCalledWith([ cell_id ])
    expect(stockUpdateOne).toHaveBeenCalledTimes(1)
    expect(stockUpdateOne.mock.calls[0][0]).toMatchObject({
      id: camp_stock.id,
      plastic: 542,
      mushroom: 1_562,
      last_plastic_gather: 5_000_000,
      last_mushroom_gather: 5_000_000,
      last_plasma_gather: 5_000_000,
      last_water_gather: 5_000_000
    })
  })

  it('makes the outpost permanent even without a stock row on its cell', async () => {
    listByCellIds.mockResolvedValue([])

    await outpostSetPermanent({
      outpost_id,
      player_id
    })

    assert.strictEqual(updateOne.mock.calls.length, 1)
    expect(stockUpdateOne).not.toHaveBeenCalled()
  })

  it('should no-op when outpost is already permanent', async () => {
    const recorder = spyObjectiveRecorder()
    getById.mockResolvedValue(OutpostEntity.create({
      id: outpost_id,
      player_id,
      cell_id,
      type: OutpostType.PERMANENT
    }))

    await outpostSetPermanent({
      outpost_id,
      player_id 
    })

    assert.strictEqual(updateOne.mock.calls.length, 0)
    expect(stockUpdateOne).not.toHaveBeenCalled()
    expect(recorder.notify).not.toHaveBeenCalled()
  })
})
