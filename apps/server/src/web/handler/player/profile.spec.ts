import type { MockInstance } from 'vitest'
import {
  NextFunction, Request, Response
} from 'express'
import { PlayerProfileQuery } from '#query/player/profile'
import { PlayerError } from '#core/player/error'
import { playerProfileHandler } from './profile'

describe('playerProfileHandler (slice 054)', () => {
  let res: {
    status: MockInstance
    json: MockInstance
    setHeader: MockInstance
    locals: Record<string, unknown>
  }
  let next: MockInstance

  beforeEach(() => {
    res = {
      status: vi.fn().mockReturnThis(),
      json: vi.fn().mockReturnThis(),
      setHeader: vi.fn().mockReturnThis(),
      locals: { player_id: 'viewer' },
    }
    next = vi.fn()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  const call = () => playerProfileHandler(
    { params: { player_id: 'target' } } as unknown as Request,
    res as unknown as Response,
    next as unknown as NextFunction
  )

  it('answers the profile with a 60 s private cache header', async () => {
    const data = { id: 'target' }
    const run = vi.spyOn(PlayerProfileQuery.prototype, 'run').mockResolvedValue(data as never)

    await call()

    expect(run).toHaveBeenCalledWith({
      viewer_id: 'viewer',
      player_id: 'target'
    })
    expect(res.setHeader).toHaveBeenCalledWith('Cache-Control', 'private, max-age=60')
    expect(res.json).toHaveBeenCalledWith({
      status: 'ok',
      data
    })
  })

  it('answers 404 player:not-found for an unknown player', async () => {
    vi.spyOn(PlayerProfileQuery.prototype, 'run').mockRejectedValue(new Error(PlayerError.NOT_FOUND))

    await call()

    expect(res.status).toHaveBeenCalledWith(404)
    expect(res.json).toHaveBeenCalledWith({
      status: 'nok',
      error_code: PlayerError.NOT_FOUND
    })
    expect(next).not.toHaveBeenCalled()
  })

  it('passes other errors on', async () => {
    const error = new Error('boom')
    vi.spyOn(PlayerProfileQuery.prototype, 'run').mockRejectedValue(error)

    await call()

    expect(next).toHaveBeenCalledWith(error)
  })
})
