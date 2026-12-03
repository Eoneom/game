import type { MockInstance } from 'vitest'
import type {
  NextFunction,
  Request,
  Response,
} from 'express'
import * as rebuild from '#app/command/territory/rebuild'
import { WorldError } from '#core/world/error'
import { TerritoryError } from '#core/territory/error'
import { WorldTerritoryQuery } from '#query/world/territory'
import { TerritoryPassagePositionQuery } from '#query/world/territory-passage'
import { adminTerritoryRebuildHandler } from '#web/handler/admin/territory/index'
import { worldTerritoryHandler } from './territory'
import { worldTerritoryPassageHandler } from './territory-passage'

/** `GET /world/territory`, `GET /world/territory/passage/:movement_id`, `POST /admin/territory/rebuild` (slice 065). */
describe('territory handlers', () => {
  let req: Partial<Request>
  let res: { status: MockInstance, json: MockInstance, locals: Record<string, unknown> }
  let next: MockInstance

  beforeEach(() => {
    req = {
      query: {},
      params: {},
    }
    res = {
      status: vi.fn().mockReturnThis(),
      json: vi.fn().mockReturnThis(),
      locals: { player_id: 'p1' },
    }
    next = vi.fn()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  const call = (handler: (req: Request, res: Response, next: NextFunction) => unknown) => handler(req as Request, res as unknown as Response, next as unknown as NextFunction)

  it('territory: answers 400 when a bound is missing', async () => {
    req.query = {
      min_x: '1',
      max_x: '10',
      min_y: '1',
    }
    await call(worldTerritoryHandler)
    expect(res.status).toHaveBeenCalledWith(400)
    expect(res.json).toHaveBeenCalledWith({
      status: 'nok',
      error_code: WorldError.INVALID_BOUNDS,
    })
  })

  it('territory: runs for the authenticated player and bounds', async () => {
    const data = {
      owners: [],
      rows: [],
    }
    const run = vi.spyOn(WorldTerritoryQuery.prototype, 'run').mockResolvedValue(data)
    req.query = {
      min_x: '1',
      max_x: '10',
      min_y: '2',
      max_y: '20',
    }
    await call(worldTerritoryHandler)
    expect(run).toHaveBeenCalledWith({
      player_id: 'p1',
      min_x: 1,
      max_x: 10,
      min_y: 2,
      max_y: 20,
    })
    expect(res.json).toHaveBeenCalledWith({
      status: 'ok',
      data,
    })
  })

  it('passage position: answers the cell, or hands not-visible to the error middleware', async () => {
    const run = vi.spyOn(TerritoryPassagePositionQuery.prototype, 'run').mockResolvedValue({
      coordinates: {
        x: 3,
        y: 4,
      },
    })
    req.params = { movement_id: 'm1' }
    await call(worldTerritoryPassageHandler)
    expect(run).toHaveBeenCalledWith({
      player_id: 'p1',
      movement_id: 'm1',
    })
    expect(res.json).toHaveBeenCalledWith({
      status: 'ok',
      data: {
        coordinates: {
          x: 3,
          y: 4,
        },
      },
    })

    const error = new Error(TerritoryError.PASSAGE_NOT_VISIBLE)
    run.mockRejectedValue(error)
    await call(worldTerritoryPassageHandler)
    expect(next).toHaveBeenCalledWith(error)
  })

  it('admin rebuild: answers the rebuilt counts', async () => {
    vi.spyOn(rebuild, 'rebuildTerritory').mockResolvedValue({
      cells: 120,
      players: 4,
    })
    await call(adminTerritoryRebuildHandler)
    expect(res.json).toHaveBeenCalledWith({
      status: 'ok',
      data: {
        cells: 120,
        players: 4,
      },
    })
  })
})
