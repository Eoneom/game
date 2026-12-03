import type { MockInstance } from 'vitest'
import {
  Request, Response, NextFunction
} from 'express'
import { troopListMovementHandler } from './list'
import { TroopMovementListQuery } from '#query/troop/movement/list'
import { MovementEntity } from '#core/troop/movement/entity'
import { MovementAction } from '#core/troop/constant/movement-action'
import { MovementKind } from '#core/troop/constant/movement-kind'
import { TroopCode } from '#core/troop/constant/code'
import { TroopEntity } from '#core/troop/entity'

type MockRes = {
  status: MockInstance
  json: MockInstance
  send: MockInstance
  locals: Record<string, unknown>
}

const movement = MovementEntity.create({
  id: 'm1',
  player_id: 'p1',
  action: MovementAction.EXPLORE,
  origin: {
    x: 0,
    y: 0
  },
  destination: {
    x: 3,
    y: 4
  },
  started_at: 1_743_999_900_000,
})

/** The current leg (slice 068 §2.3) as the query hands it over. */
const legOf = ({
  path,
  started_at,
  reason = null,
}: {
  path: [number, number][]
  started_at: number
  reason?: 'in_battle' | 'exchange' | null
}) => ({
  leg_departure_at: started_at,
  leg_start_index: 0,
  paused_until: null,
  path,
  target_movement_id: null,
  controls: {
    can_halt: reason === null,
    can_redirect: reason === null,
    reason,
  },
  current: null,
})

const queryResult = {
  movements: [
    {
      movement,
      arrive_at: 1_744_000_000_000,
      battle_id: null,
      troops: [
        TroopEntity.create({
          id: 't1',
          code: TroopCode.EXPLORER,
          count: 2,
          player_id: 'p1',
          cell_id: null,
          movement_id: 'm1',
        }),
      ],
      leg: legOf({
        path: [
          [
            0,
            0,
          ],
          [
            3,
            4,
          ],
        ],
        started_at: 1_743_999_900_000,
      }),
    },
    {
      movement: MovementEntity.create({
        id: 'm2',
        player_id: 'p1',
        action: MovementAction.BASE,
        origin: {
          x: 5,
          y: 5
        },
        destination: {
          x: 1,
          y: 1
        },
        exchange_trade_id: 'trade-1',
        is_return: true,
      }),
      arrive_at: 1_744_000_100_000,
      battle_id: null,
      troops: [],
      leg: legOf({
        path: [],
        started_at: 0,
        reason: 'exchange',
      }),
    },
    {
      movement: MovementEntity.create({
        id: 'm3',
        player_id: 'p1',
        action: MovementAction.ATTACK,
        origin: {
          x: 0,
          y: 0
        },
        destination: {
          x: 2,
          y: 2
        },
      }),
      arrive_at: 1_743_999_000_000,
      battle_id: 'b1',
      troops: [],
      leg: legOf({
        path: [],
        started_at: 0,
        reason: 'in_battle',
      }),
    },
  ]
}

describe('troopListMovementHandler', () => {
  let req: Partial<Request>
  let res: MockRes
  let next: MockInstance

  beforeEach(() => {
    req = {}
    res = {
      status: vi.fn().mockReturnThis(),
      json: vi.fn().mockReturnThis(),
      send: vi.fn().mockReturnThis(),
      locals: { player_id: 'p1' }
    }
    next = vi.fn()
    vi.spyOn(TroopMovementListQuery.prototype, 'run').mockResolvedValue(queryResult as any)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('calls next with error when query throws', async () => {
    const error = new Error('query error')
    vi.spyOn(TroopMovementListQuery.prototype, 'run').mockRejectedValue(error)
    await troopListMovementHandler(req as Request, res as unknown as Response, next as NextFunction)
    expect(next).toHaveBeenCalledWith(error)
  })

  it('calls next with error when player_id is not in context', async () => {
    res.locals = {}
    await troopListMovementHandler(req as Request, res as unknown as Response, next as NextFunction)
    expect(next).toHaveBeenCalledWith(expect.any(Error))
  })

  it('returns mapped movement list on success', async () => {
    await troopListMovementHandler(req as Request, res as unknown as Response, next as NextFunction)
    expect(res.json).toHaveBeenCalledWith({
      status: 'ok',
      data: {
        movements: [
          {
            id: 'm1',
            action: MovementAction.EXPLORE,
            kind: MovementKind.OUTGOING,
            origin: {
              x: 0,
              y: 0
            },
            destination: {
              x: 3,
              y: 4
            },
            // No stored path: the straight segment (slice 055).
            path: [
              [
                0,
                0,
              ],
              [
                3,
                4,
              ],
            ],
            // Departure time from `movement.started_at` (slice 044).
            departure_at: 1_743_999_900_000,
            arrive_at: 1_744_000_000_000,
            // The current leg (slice 068 §2.3).
            leg_departure_at: 1_743_999_900_000,
            leg_start_index: 0,
            paused_until: null,
            target_movement_id: null,
            controls: {
              can_halt: true,
              can_redirect: true,
              reason: null,
            },
            battle_id: null,
            route_id: null,
            resources: {
              plastic: 0,
              mushroom: 0,
              plasma: 0,
              water: 0 
            },
            troops: [
              {
                code: TroopCode.EXPLORER,
                count: 2
              }
            ],
            site: null,
            site_event: null,
          },
          expect.objectContaining({
            id: 'm2',
            kind: MovementKind.CONVOY,
            battle_id: null,
            troops: [],
          }),
          expect.objectContaining({
            id: 'm3',
            kind: MovementKind.OUTGOING,
            battle_id: 'b1',
            controls: {
              can_halt: false,
              can_redirect: false,
              reason: 'in_battle',
            },
          }),
        ]
      }
    })
  })
})
