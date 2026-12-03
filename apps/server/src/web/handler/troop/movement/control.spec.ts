import type { MockInstance } from 'vitest'
import type {
  NextFunction,
  Request,
  Response,
} from 'express'
import { RequestError } from '@eoneom/api-client'
import * as control from '#app/command/troop/movement/control'
import { CombatStrategy } from '#core/combat/value/combat-strategy'
import { MovementAction } from '#core/troop/constant/movement-action'
import { TroopError } from '#core/troop/error'
import {
  troopMovementHaltHandler,
  troopMovementRedirectHandler,
} from './control'

type MockRes = {
  status: MockInstance
  json: MockInstance
  locals: Record<string, unknown>
}

/** `POST /troop/movement/:movement_id/halt` and `/redirect` (slice 068 §3, §5). */
describe('movement control handlers (slice 068)', () => {
  let req: Partial<Request>
  let res: MockRes
  let next: MockInstance

  beforeEach(() => {
    req = {
      params: { movement_id: 'm1' },
      body: {},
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

  it('halt answers the placement and passes domain errors on', async () => {
    const result = {
      joined: 'post' as const,
      post_id: 'post-1',
      coordinates: {
        x: 5,
        y: 10,
      },
    }
    const halt = vi.spyOn(control, 'haltTroopMovement').mockResolvedValue(result as never)
    await call(troopMovementHaltHandler)
    expect(halt).toHaveBeenCalledWith({
      player_id: 'p1',
      movement_id: 'm1',
    })
    expect(res.json).toHaveBeenCalledWith({
      status: 'ok',
      data: result,
    })

    const error = new Error(TroopError.MOVEMENT_CONTROL_NOT_ALLOWED)
    halt.mockRejectedValueOnce(error)
    await call(troopMovementHaltHandler)
    expect(next).toHaveBeenCalledWith(error)
  })

  it('redirect needs a destination unless it intercepts', async () => {
    const redirect = vi.spyOn(control, 'redirectTroopMovement').mockResolvedValue({
      movement_id: 'm1',
      arrive_at: 50,
      path: [],
    })
    await call(troopMovementRedirectHandler)
    expect(res.status).toHaveBeenCalledWith(400)
    expect(res.json).toHaveBeenCalledWith({
      status: 'nok',
      error_code: RequestError.DESTINATION_NOT_FOUND,
    })
    expect(redirect).not.toHaveBeenCalled()

    req.body = {
      action: MovementAction.INTERCEPT,
      target_movement_id: 'prey',
      combat_strategy: CombatStrategy.BALANCED,
    }
    await call(troopMovementRedirectHandler)
    expect(redirect).toHaveBeenCalledWith({
      player_id: 'p1',
      movement_id: 'm1',
      action: MovementAction.INTERCEPT,
      combat_strategy: CombatStrategy.BALANCED,
      target_movement_id: 'prey',
    })
  })

  it('redirect parses the order, drops unknown values and answers the path as turn points', async () => {
    const meeting = {
      coordinates: {
        x: 5,
        y: 14,
      },
      meet_at: 40,
    }
    const redirect = vi.spyOn(control, 'redirectTroopMovement').mockResolvedValue({
      movement_id: 'm1',
      arrive_at: 50,
      path: [
        {
          x: 5,
          y: 10,
        },
        {
          x: 5,
          y: 11,
        },
        {
          x: 5,
          y: 12,
        },
        {
          x: 6,
          y: 12,
        },
      ],
      meeting,
    })
    req.body = {
      destination: {
        x: 6,
        y: 12,
      },
      action: 'teleport',
      combat_strategy: 'reckless',
      site_stance: 'nope',
    }
    await call(troopMovementRedirectHandler)
    expect(redirect).toHaveBeenCalledWith({
      player_id: 'p1',
      movement_id: 'm1',
      destination: {
        x: 6,
        y: 12,
      },
    })
    expect(res.json).toHaveBeenCalledWith({
      status: 'ok',
      data: {
        movement_id: 'm1',
        arrive_at: 50,
        path: [
          [
            5,
            10,
          ],
          [
            5,
            12,
          ],
          [
            6,
            12,
          ],
        ],
        meeting,
      },
    })
  })
})
