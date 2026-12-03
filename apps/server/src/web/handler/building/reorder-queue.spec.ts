import { RequestError } from '@eoneom/api-client'
import {
  vi, type MockInstance
} from 'vitest'
import {
  Request, Response, NextFunction
} from 'express'
import { buildingReorderQueueHandler } from './reorder-queue'
import { reorderBuildingUpgradeQueue } from '#command/building/reorder-queue'

vi.mock('#command/building/reorder-queue')

type MockRes = {
  status: MockInstance
  json: MockInstance
  send: MockInstance
  locals: Record<string, unknown>
}

describe('buildingReorderQueueHandler', () => {
  let req: Partial<Request>
  let res: MockRes
  let next: MockInstance

  beforeEach(() => {
    req = {
      body: {
        city_id: 'c1',
        queue_item_ids: [
          'q2',
          'q1'
        ]
      }
    }
    res = {
      status: vi.fn().mockReturnThis(),
      json: vi.fn().mockReturnThis(),
      send: vi.fn().mockReturnThis(),
      locals: { player_id: 'p1' }
    }
    next = vi.fn()
    ;(reorderBuildingUpgradeQueue as unknown as MockInstance).mockResolvedValue(undefined)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('returns 400 when city_id is missing', async () => {
    req.body = { queue_item_ids: [ 'q1' ] }
    await buildingReorderQueueHandler(req as unknown as Request, res as unknown as Response, next as unknown as NextFunction)
    expect(res.status).toHaveBeenCalledWith(400)
    expect(res.json).toHaveBeenCalledWith({
      status: 'nok',
      error_code: RequestError.CITY_ID_NOT_FOUND
    })
  })

  it('returns 400 when queue_item_ids is not a list of ids', async () => {
    for (const queue_item_ids of [
      undefined,
      'q1',
      [
        1,
        2
      ]
    ]) {
      req.body = {
        city_id: 'c1',
        queue_item_ids
      }
      await buildingReorderQueueHandler(req as unknown as Request, res as unknown as Response, next as unknown as NextFunction)
      expect(res.json).toHaveBeenLastCalledWith({
        status: 'nok',
        error_code: RequestError.QUEUE_ITEM_IDS_NOT_FOUND
      })
    }
    expect(reorderBuildingUpgradeQueue).not.toHaveBeenCalled()
  })

  it('calls next with the command error', async () => {
    const error = new Error('building:queue-mismatch')
    ;(reorderBuildingUpgradeQueue as unknown as MockInstance).mockRejectedValue(error)
    await buildingReorderQueueHandler(req as unknown as Request, res as unknown as Response, next as unknown as NextFunction)
    expect(next).toHaveBeenCalledWith(error)
  })

  it('returns ok on success', async () => {
    await buildingReorderQueueHandler(req as unknown as Request, res as unknown as Response, next as unknown as NextFunction)
    expect(reorderBuildingUpgradeQueue).toHaveBeenCalledWith({
      player_id: 'p1',
      city_id: 'c1',
      queue_item_ids: [
        'q2',
        'q1'
      ]
    })
    expect(res.json).toHaveBeenCalledWith({ status: 'ok' })
  })
})
