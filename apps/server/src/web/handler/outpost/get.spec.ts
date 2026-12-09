import { RequestError } from '@eoneom/api-client'
import type { MockInstance } from 'vitest'
import {
  Request, Response, NextFunction
} from 'express'
import { outpostGetHandler } from './get'
import { OutpostGetQuery } from '#query/outpost/get'

type MockRes = {
  status: MockInstance
  json: MockInstance
  send: MockInstance
  locals: Record<string, unknown>
}

const queryResult = {
  outpost: {
    id: 'o1',
    type: 'permanent',
    default_combat_strategy: 'hold_the_line'
  },
  cell: {
    coordinates: {
      x: 3,
      y: 5 }
  },
  resource_stock: {
    plastic: 150,
    mushroom: 75,
    plasma: 0
  },
  earnings_per_second: {
    plastic: 0.24,
    mushroom: 0.2,
    plasma: 0
  },
  pre_cell_earnings_per_second: {
    plastic: 0.24,
    mushroom: 0.2,
    plasma: 0
  },
  cell_resource_coefficient: {
    plastic: 1,
    mushroom: 1,
    plasma: 0
  },
  technology_production_multiplier: {
    plastic: 1.1,
    mushroom: 1.05,
    plasma: 1.15
  },
  faction_production_multiplier: {
    plastic: 0.9,
    mushroom: 1.1,
    plasma: 1,
    water: 1
  },
  warehouses_capacity: {
    plastic: 2000,
    mushroom: 1500
  },
  warehouse_full_in_seconds: {
    plastic: 0,
    mushroom: 0
  }
}

describe('outpostGetHandler', () => {
  let req: Partial<Request>
  let res: MockRes
  let next: MockInstance

  beforeEach(() => {
    req = { params: { outpost_id: 'o1' } }
    res = {
      status: vi.fn().mockReturnThis(),
      json: vi.fn().mockReturnThis(),
      send: vi.fn().mockReturnThis(),
      locals: { player_id: 'p1' }
    }
    next = vi.fn()
    vi.spyOn(OutpostGetQuery.prototype, 'run').mockResolvedValue(queryResult as any)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('returns 400 when outpost_id is missing', async () => {
    req.params = {}
    await outpostGetHandler(req as unknown as Request, res as unknown as Response, next as NextFunction)
    expect(res.status).toHaveBeenCalledWith(400)
    expect(res.json).toHaveBeenCalledWith({
      status: 'nok',
      error_code: RequestError.OUTPOST_ID_NOT_FOUND
    })
  })

  it('calls next with error when query throws', async () => {
    const error = new Error('query error')
    vi.spyOn(OutpostGetQuery.prototype, 'run').mockRejectedValue(error)
    await outpostGetHandler(req as unknown as Request, res as unknown as Response, next as NextFunction)
    expect(next).toHaveBeenCalledWith(error)
  })

  it('returns outpost data on success', async () => {
    await outpostGetHandler(req as unknown as Request, res as unknown as Response, next as NextFunction)
    expect(res.json).toHaveBeenCalledWith({
      status: 'ok',
      data: {
        // Slice 070: the neutral occupation port (no militia, no occupation).
        militia: {
          current: 0,
          full: 0,
          full_at: null,
        },
        occupation: null,
        occupation_immune_until: null,
        id: 'o1',
        coordinates: {
          x: 3,
          y: 5 },
        type: 'permanent',
        default_combat_strategy: 'hold_the_line',
        plastic: 150,
        mushroom: 75,
        plasma: 0,
        earnings_per_second: {
          plastic: 0.24,
          mushroom: 0.2,
          plasma: 0
        },
        pre_cell_earnings_per_second: {
          plastic: 0.24,
          mushroom: 0.2,
          plasma: 0
        },
        cell_resource_coefficient: {
          plastic: 1,
          mushroom: 1
        },
        technology_production_multiplier: {
          plastic: 1.1,
          mushroom: 1.05,
          plasma: 1.15
        },
        faction_production_multiplier: {
          plastic: 0.9,
          mushroom: 1.1
        },
        world_events: [],
        warehouses_capacity: {
          plastic: 2000,
          mushroom: 1500
        },
        warehouse_full_in_seconds: {
          plastic: 0,
          mushroom: 0
        }
      }
    })
  })
})
