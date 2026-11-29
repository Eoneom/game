import { RequestError } from '@eoneom/api-client'
import {
  vi, type MockInstance 
} from 'vitest'
import {
  Request, Response, NextFunction 
} from 'express'
import { loginHandler } from './login'
import { loginAuth } from '#command/auth/login'
import { Factory } from '#adapter/factory'

vi.mock('#command/auth/login')

type MockRes = {
  status: MockInstance
  json: MockInstance
  send: MockInstance
  locals: Record<string, unknown>
}

describe('loginHandler', () => {
  let req: Partial<Request>
  let res: MockRes
  let next: MockInstance
  let tryConsume: MockInstance

  beforeEach(() => {
    vi.clearAllMocks()
    tryConsume = vi.fn().mockReturnValue(true)
    vi.spyOn(Factory, 'getRateLimiter').mockReturnValue({ tryConsume } as never)
    req = {
      body: {
        player_name: 'Alice',
        password: 'a strong password'
      },
      ip: '203.0.113.7'
    } as Partial<Request>
    res = {
      status: vi.fn().mockReturnThis(),
      json: vi.fn().mockReturnThis(),
      send: vi.fn().mockReturnThis(),
      locals: {}
    }
    next = vi.fn()
    vi.mocked(loginAuth).mockResolvedValue({ token: 'tok123' })
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('returns 400 when player_name is missing', async () => {
    req.body = { password: 'a strong password' }
    await loginHandler(req as unknown as Request, res as unknown as Response, next as NextFunction)
    expect(res.status).toHaveBeenCalledWith(400)
    expect(res.json).toHaveBeenCalledWith({
      status: 'nok',
      error_code: RequestError.PLAYER_NAME_NOT_FOUND 
    })
  })

  it('returns 400 when password is missing (slice 062)', async () => {
    req.body = { player_name: 'Alice' }
    await loginHandler(req as unknown as Request, res as unknown as Response, next as NextFunction)
    expect(res.status).toHaveBeenCalledWith(400)
    expect(res.json).toHaveBeenCalledWith({
      status: 'nok',
      error_code: RequestError.PASSWORD_NOT_FOUND
    })
    expect(loginAuth).not.toHaveBeenCalled()
  })

  it('calls next with error when loginAuth throws', async () => {
    const error = new Error('auth error')
    vi.mocked(loginAuth).mockRejectedValue(error)
    await loginHandler(req as unknown as Request, res as unknown as Response, next as NextFunction)
    expect(next).toHaveBeenCalledWith(error)
  })

  it('returns token on success', async () => {
    await loginHandler(req as unknown as Request, res as unknown as Response, next as NextFunction)
    expect(loginAuth).toHaveBeenCalledWith({
      player_name: 'Alice',
      password: 'a strong password'
    })
    expect(res.status).toHaveBeenCalledWith(200)
    expect(res.send).toHaveBeenCalledWith({
      status: 'ok',
      data: { token: 'tok123' } 
    })
  })

  it('counts attempts per IP (30 per hour) and per lowercased name (10 per 15 min) (slice 062)', async () => {
    await loginHandler(req as unknown as Request, res as unknown as Response, next as NextFunction)
    expect(tryConsume).toHaveBeenCalledWith({
      key: 'http:auth:ip:203.0.113.7',
      max: 30,
      window_ms: 60 * 60 * 1000
    })
    expect(tryConsume).toHaveBeenCalledWith({
      key: 'http:auth:name:alice',
      max: 10,
      window_ms: 15 * 60 * 1000
    })
  })

  it('answers 429 request:rate-limited without checking the password once the attempts are used up', async () => {
    tryConsume.mockReturnValueOnce(true).mockReturnValueOnce(false)
    await loginHandler(req as unknown as Request, res as unknown as Response, next as NextFunction)
    expect(res.status).toHaveBeenCalledWith(429)
    expect(res.json).toHaveBeenCalledWith({
      status: 'nok',
      error_code: RequestError.RATE_LIMITED
    })
    expect(loginAuth).not.toHaveBeenCalled()
  })
})
