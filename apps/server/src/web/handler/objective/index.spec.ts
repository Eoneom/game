import type { MockInstance } from 'vitest'
import {
  NextFunction,
  Request,
  Response
} from 'express'
import {
  ObjectiveWorld,
  PLAYER_ID,
  SYSTEM_PLAYER_ID
} from '#app/test-support/objective-world'
import { PlayerError } from '#core/player/error'
import {
  objectiveOverviewHandler,
  playerAchievementsHandler
} from '#web/handler/objective'

describe('objective handlers (slice 052)', () => {
  let res: {
    status: MockInstance
    json: MockInstance
    locals: Record<string, unknown>
  }
  let next: MockInstance
  let world: ObjectiveWorld

  beforeEach(() => {
    world = new ObjectiveWorld().install()
    res = {
      status: vi.fn().mockReturnThis(),
      json: vi.fn().mockReturnThis(),
      locals: { player_id: PLAYER_ID },
    }
    next = vi.fn()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  const achievements = (player_id: string) => playerAchievementsHandler(
    { params: { player_id } } as unknown as Request,
    res as unknown as Response,
    next as unknown as NextFunction
  )

  it('answers the public achievements of a player and an empty list for a system player', async () => {
    world.achievements.push({
      player_id: PLAYER_ID,
      code: 'relic_bearer',
      tier: 'bronze',
      earned_at: 5,
      backfilled: false,
    })
    await achievements(PLAYER_ID)
    expect(res.json).toHaveBeenCalledWith({
      status: 'ok',
      data: {
        player_id: PLAYER_ID,
        title_code: null,
        achievements: [],
      },
    })

    await achievements(SYSTEM_PLAYER_ID)
    expect(res.json).toHaveBeenLastCalledWith({
      status: 'ok',
      data: {
        player_id: SYSTEM_PLAYER_ID,
        title_code: null,
        achievements: [],
      },
    })
  })

  it('answers 404 player:not-found for a malformed or unknown id', async () => {
    await achievements('nope')
    await achievements('99999999-9999-4999-8999-999999999999')
    expect(res.status.mock.calls).toEqual([
      [ 404 ],
      [ 404 ],
    ])
    expect(res.json).toHaveBeenCalledWith({
      status: 'nok',
      error_code: PlayerError.NOT_FOUND,
    })
    expect(next).not.toHaveBeenCalled()
  })

  it('evaluates before answering the overview', async () => {
    await objectiveOverviewHandler(
      {} as Request,
      res as unknown as Response,
      next as unknown as NextFunction
    )
    expect(next).not.toHaveBeenCalled()
    const { data } = res.json.mock.calls[0][0]
    expect(data.guide).toMatchObject({
      done: 0,
      total: 25,
      finished: false,
    })
    expect(data.guide.current).toMatchObject({
      code: 'guide_recycling',
      status: 'active',
      position: {
        index: 1,
        total: 25,
      },
      progress: {
        current: 1,
        target: 2,
      },
    })
    expect(data.daily.tasks.map((task: { code: string }) => task.code)).toEqual([ 'task_build' ])
    expect(data.claimable_count).toBe(0)
  })
})
