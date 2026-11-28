import { WorldError } from '#core/world/error'
import { Terrain } from '#core/world/value/terrain'
import { FactionCode } from '#core/faction/constant/code'
import { OutpostType } from '#core/outpost/constant/type'
import type { MockInstance } from 'vitest'
import {
  Request, Response, NextFunction
} from 'express'
import { worldGetCellsHandler } from './get-cells'
import { WorldGetCellsQuery } from '#query/world/get-cells'

type MockRes = {
  status: MockInstance
  json: MockInstance
  send: MockInstance
  locals: Record<string, unknown>
}

const queryResult = {
  cells: [
    {
      id: 'cell1',
      coordinates: {
        x: 2,
        y: 3
      },
      terrain: Terrain.FOREST,
      resource_coefficient: {
        plastic: 1.2,
        mushroom: 0.8,
        plasma: 0
      },
      solar_coefficient: 1.4
    },
    {
      id: 'cell2',
      coordinates: {
        x: 2,
        y: 4
      },
      terrain: Terrain.PLAIN,
      resource_coefficient: {
        plastic: 0.5,
        mushroom: 1.5,
        plasma: 0
      },
      solar_coefficient: 1.1
    }
  ],
  explored_cell_ids: [ 'cell1' ],
  viewer_faction_code: FactionCode.THE_CONFEDERATION,
  settlements: {
    cities: [
      {
        id: 'city-1',
        name: 'Alpha',
        player_id: 'p2',
        faction_code: FactionCode.THE_TECHNOLOGICAL_SINGULARITY,
        coordinates: {
          x: 2,
          y: 3
        }
      }
    ],
    outposts: [
      {
        id: 'outpost-1',
        player_id: 'p1',
        faction_code: FactionCode.THE_CONFEDERATION,
        type: OutpostType.TEMPORARY,
        coordinates: {
          x: 2,
          y: 4
        }
      }
    ]
  }
}

describe('worldGetCellsHandler', () => {
  let req: Partial<Request>
  let res: MockRes
  let next: MockInstance

  beforeEach(() => {
    req = {
      query: {
        min_x: '1',
        max_x: '5',
        min_y: '1',
        max_y: '5'
      }
    }
    res = {
      status: vi.fn().mockReturnThis(),
      json: vi.fn().mockReturnThis(),
      send: vi.fn().mockReturnThis(),
      locals: { player_id: 'p1' }
    }
    next = vi.fn()
    vi.spyOn(WorldGetCellsQuery.prototype, 'run').mockResolvedValue(queryResult as any)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('returns 400 when a bound is missing', async () => {
    req.query = {
      min_x: '1',
      max_x: '5',
      min_y: '1'
    }
    await worldGetCellsHandler(req as unknown as Request, res as unknown as Response, next as NextFunction)
    expect(res.status).toHaveBeenCalledWith(400)
    expect(res.json).toHaveBeenCalledWith({
      status: 'nok',
      error_code: WorldError.INVALID_BOUNDS
    })
  })

  it('calls next with error when query throws', async () => {
    const error = new Error('query error')
    vi.spyOn(WorldGetCellsQuery.prototype, 'run').mockRejectedValue(error)
    await worldGetCellsHandler(req as unknown as Request, res as unknown as Response, next as NextFunction)
    expect(next).toHaveBeenCalledWith(error)
  })

  it('omits characteristic when detail=terrain even if explored', async () => {
    req.query = {
      ...req.query,
      detail: 'terrain',
    }
    vi.spyOn(WorldGetCellsQuery.prototype, 'run').mockResolvedValue({
      ...queryResult,
      settlements: {
        cities: [],
        outposts: [],
      },
    } as any)
    await worldGetCellsHandler(req as unknown as Request, res as unknown as Response, next as NextFunction)
    expect(WorldGetCellsQuery.prototype.run).toHaveBeenCalledWith({
      player_id: 'p1',
      min_x: 1,
      max_x: 5,
      min_y: 1,
      max_y: 5,
      detail: 'terrain',
    })
    expect(res.json).toHaveBeenCalledWith({
      status: 'ok',
      data: {
        viewer: {
          player_id: 'p1',
          faction_code: FactionCode.THE_CONFEDERATION,
        },
        cells: [
          {
            coordinates: {
              x: 2,
              y: 3,
            },
            terrain: Terrain.FOREST,
            explored: true,
            characteristic: undefined,
          },
          {
            coordinates: {
              x: 2,
              y: 4,
            },
            terrain: Terrain.PLAIN,
            explored: false,
            characteristic: undefined,
          },
        ],
        settlements: {
          cities: [],
          outposts: [],
        },
      },
    })
  })

  it('returns mapped cells on success', async () => {
    await worldGetCellsHandler(req as unknown as Request, res as unknown as Response, next as NextFunction)
    expect(res.json).toHaveBeenCalledWith({
      status: 'ok',
      data: {
        viewer: {
          player_id: 'p1',
          faction_code: FactionCode.THE_CONFEDERATION
        },
        cells: [
          {
            coordinates: {
              x: 2,
              y: 3
            },
            terrain: Terrain.FOREST,
            explored: true,
            characteristic: {
              resource_coefficient: {
                plastic: 1.2,
                mushroom: 0.8
              },
              solar_coefficient: 1.4
            }
          },
          {
            coordinates: {
              x: 2,
              y: 4
            },
            terrain: Terrain.PLAIN,
            explored: false,
            characteristic: undefined
          }
        ],
        settlements: queryResult.settlements
      }
    })
  })
})
