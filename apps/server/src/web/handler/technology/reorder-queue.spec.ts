import { RequestError } from '@eoneom/api-client'
import {
  vi, type MockInstance
} from 'vitest'
import {
  Request, Response, NextFunction
} from 'express'
import { technologyReorderQueueHandler } from './reorder-queue'
import { reorderTechnologyResearchQueue } from '#command/technology/reorder-queue'

vi.mock('#command/technology/reorder-queue')

describe('technologyReorderQueueHandler', () => {
  let res: { status: MockInstance, json: MockInstance, locals: Record<string, unknown> }
  let next: MockInstance

  beforeEach(() => {
    res = {
      status: vi.fn().mockReturnThis(),
      json: vi.fn().mockReturnThis(),
      locals: { player_id: 'p1' }
    }
    next = vi.fn()
    ;(reorderTechnologyResearchQueue as unknown as MockInstance).mockResolvedValue(undefined)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('returns 400 when queue_item_ids is missing', async () => {
    await technologyReorderQueueHandler({ body: {} } as Request, res as unknown as Response, next as unknown as NextFunction)
    expect(res.status).toHaveBeenCalledWith(400)
    expect(res.json).toHaveBeenCalledWith({
      status: 'nok',
      error_code: RequestError.QUEUE_ITEM_IDS_NOT_FOUND
    })
  })

  it('reorders the player-wide queue', async () => {
    await technologyReorderQueueHandler(
      {
        body: {
          queue_item_ids: [
            'q2',
            'q1'
          ]
        }
      } as Request,
      res as unknown as Response,
      next as unknown as NextFunction
    )
    expect(reorderTechnologyResearchQueue).toHaveBeenCalledWith({
      player_id: 'p1',
      queue_item_ids: [
        'q2',
        'q1'
      ]
    })
    expect(res.json).toHaveBeenCalledWith({ status: 'ok' })
  })
})
