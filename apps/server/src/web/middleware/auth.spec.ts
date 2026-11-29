import { RequestError } from '@eoneom/api-client'
import type {
  NextFunction, Request, Response
} from 'express'
import { authMiddleware } from './auth'
import { authorizeAuth } from '#app/command/auth/authorize'
import { Factory } from '#adapter/factory'
import { AuthError } from '#core/auth/error'

vi.mock('#app/command/auth/authorize', () => ({ authorizeAuth: vi.fn() }))

describe('authMiddleware (slice 062)', () => {
  let tryConsume: ReturnType<typeof vi.fn>
  const makeRes = () => ({
    status: vi.fn().mockReturnThis(),
    json: vi.fn().mockReturnThis(),
    locals: {} as Record<string, unknown>
  })

  beforeEach(() => {
    tryConsume = vi.fn().mockReturnValue(true)
    vi.spyOn(Factory, 'getRateLimiter').mockReturnValue({ tryConsume } as never)
    vi.mocked(authorizeAuth).mockResolvedValue({ player_id: 'player-1' })
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  const run = async (headers: Record<string, string>) => {
    const res = makeRes()
    const next = vi.fn()
    await authMiddleware({
      headers,
      ip: '198.51.100.4'
    } as unknown as Request, res as unknown as Response, next as NextFunction)
    return {
      res,
      next
    }
  }

  it('answers 401 without token', async () => {
    const { res } = await run({})

    expect(res.status).toHaveBeenCalledWith(401)
    expect(res.json).toHaveBeenCalledWith({
      status: 'nok',
      error_code: RequestError.TOKEN_NOT_FOUND
    })
  })

  it('accepts a raw token or a Bearer token and counts the request for the player', async () => {
    const {
      res, next 
    } = await run({ authorization: 'Bearer abc' })

    expect(authorizeAuth).toHaveBeenCalledWith(expect.objectContaining({ token: 'abc' }))
    expect(res.locals.player_id).toBe('player-1')
    expect(next).toHaveBeenCalledWith()
    expect(tryConsume).toHaveBeenCalledWith({
      key: 'http:api:player:player-1',
      max: 300,
      window_ms: 60_000
    })
  })

  it('answers 429 once the player used 300 requests in a minute', async () => {
    tryConsume.mockReturnValue(false)
    const {
      res, next 
    } = await run({ authorization: 'abc' })

    expect(res.status).toHaveBeenCalledWith(429)
    expect(res.json).toHaveBeenCalledWith({
      status: 'nok',
      error_code: RequestError.RATE_LIMITED
    })
    expect(next).not.toHaveBeenCalled()
  })

  it('passes an unknown or expired session on as auth:not-found, counted per IP', async () => {
    vi.mocked(authorizeAuth).mockRejectedValue(new Error(AuthError.NOT_FOUND))
    const { next } = await run({ authorization: 'abc' })

    expect(next).toHaveBeenCalledWith(new Error(AuthError.NOT_FOUND))
    expect(tryConsume).toHaveBeenCalledWith(expect.objectContaining({ key: 'http:api:ip:198.51.100.4' }))
  })
})
