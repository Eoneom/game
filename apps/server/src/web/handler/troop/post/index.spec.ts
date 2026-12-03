import type { MockInstance } from 'vitest'
import {
  NextFunction, Request, Response
} from 'express'
import { RequestError } from '@eoneom/api-client'
import * as actions from '#app/command/troop/post/actions'
import { FieldPostError } from '#core/troop/post/error'
import { TroopCode } from '#core/troop/constant/code'
import { TroopPostListQuery } from '#query/troop/post/list'
import { WorldSightingsQuery } from '#query/world/sightings'
import { worldSightingsHandler } from '#web/handler/world/sightings'
import {
  troopPostAdvanceHandler,
  troopPostExtendHandler,
  troopPostListHandler,
  troopPostReturnHandler,
} from './index'

type MockRes = {
  status: MockInstance
  json: MockInstance
  locals: Record<string, unknown>
}

/** `/troop/post/...` and `GET /world/sightings` handlers (slice 064). */
describe('reconnaissance handlers (slice 064)', () => {
  let req: Partial<Request>
  let res: MockRes
  let next: MockInstance

  beforeEach(() => {
    req = {
      query: {},
      params: { post_id: 'post-1' },
      body: {}
    }
    res = {
      status: vi.fn().mockReturnThis(),
      json: vi.fn().mockReturnThis(),
      locals: { player_id: 'p1' }
    }
    next = vi.fn()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  const call = (handler: (req: Request, res: Response, next: NextFunction) => unknown) => handler(req as Request, res as unknown as Response, next as unknown as NextFunction)

  it('lists the player\'s reconnaissances', async () => {
    const data = { posts: [] }
    const run = vi.spyOn(TroopPostListQuery.prototype, 'run').mockResolvedValue(data as never)
    await call(troopPostListHandler)
    expect(run).toHaveBeenCalledWith({ player_id: 'p1' })
    expect(res.json).toHaveBeenCalledWith({
      status: 'ok',
      data
    })
  })

  it('advance rejects a missing destination, then passes the parsed troops on', async () => {
    const advance = vi.spyOn(actions, 'advanceFromPost').mockResolvedValue({ movement_id: 'm1' } as never)
    await call(troopPostAdvanceHandler)
    expect(res.status).toHaveBeenCalledWith(400)
    expect(res.json).toHaveBeenCalledWith({
      status: 'nok',
      error_code: RequestError.DESTINATION_NOT_FOUND
    })
    expect(advance).not.toHaveBeenCalled()

    req.body = {
      destination: {
        x: 4,
        y: 5
      },
      troops: [
        {
          code: TroopCode.EXPLORER,
          count: 2
        },
        {
          code: TroopCode.EXPLORER,
          count: 0
        }
      ],
    }
    await call(troopPostAdvanceHandler)
    expect(advance).toHaveBeenCalledWith({
      player_id: 'p1',
      post_id: 'post-1',
      destination: {
        x: 4,
        y: 5
      },
      troops: [ {
        code: TroopCode.EXPLORER,
        count: 2
      } ],
      site_stance: undefined,
    })
    expect(res.json).toHaveBeenLastCalledWith({
      status: 'ok',
      data: { movement_id: 'm1' }
    })
  })

  it('return sends the stack home, to the chosen location when given', async () => {
    const back = vi.spyOn(actions, 'returnFromPost').mockResolvedValue({ movement_id: 'm2' } as never)
    req.body = { location_id: 'city-1' }
    await call(troopPostReturnHandler)
    expect(back).toHaveBeenCalledWith({
      player_id: 'p1',
      post_id: 'post-1',
      location_id: 'city-1',
    })
    expect(res.json).toHaveBeenCalledWith({
      status: 'ok',
      data: { movement_id: 'm2' }
    })
  })

  it('extend answers the new expiry, and hands errors to the error middleware', async () => {
    vi.spyOn(actions, 'extendPost').mockResolvedValueOnce({
      id: 'post-1',
      expires_at: 99
    } as never)
    await call(troopPostExtendHandler)
    expect(res.json).toHaveBeenCalledWith({
      status: 'ok',
      data: {
        post: {
          id: 'post-1',
          expires_at: 99
        }
      }
    })

    const error = new Error(FieldPostError.NOT_FOUND)
    vi.spyOn(actions, 'extendPost').mockRejectedValueOnce(error)
    await call(troopPostExtendHandler)
    expect(next).toHaveBeenCalledWith(error)
  })

  it('sightings answers the query for the player', async () => {
    const data = {
      stacks: [],
      movements: []
    }
    const run = vi.spyOn(WorldSightingsQuery.prototype, 'run').mockResolvedValue(data)
    await call(worldSightingsHandler)
    expect(run).toHaveBeenCalledWith({ player_id: 'p1' })
    expect(res.json).toHaveBeenCalledWith({
      status: 'ok',
      data
    })
  })
})
