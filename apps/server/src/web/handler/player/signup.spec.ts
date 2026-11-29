import { RequestError } from '@eoneom/api-client'
import {
  vi, type MockInstance 
} from 'vitest'
import {
  Request, Response, NextFunction 
} from 'express'
import { signupHandler } from './signup'
import { signupAuth } from '#command/auth/signup'
import { Factory } from '#adapter/factory'

vi.mock('#command/auth/signup')

type MockRes = {
  status: MockInstance
  json: MockInstance
  send: MockInstance
  locals: Record<string, unknown>
}

describe('signupHandler', () => {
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
        player_name: 'alice',
        city_name: 'Aliceton',
        faction_code: 'the_confederation',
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
    vi.mocked(signupAuth).mockResolvedValue({
      player_id: 'p1',
      city_id: 'c1' 
    })
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('returns 400 when player_name is missing', async () => {
    req.body = {
      city_name: 'Aliceton',
      faction_code: 'the_confederation'
    }
    await signupHandler(req as unknown as Request, res as unknown as Response, next as NextFunction)
    expect(res.status).toHaveBeenCalledWith(400)
    expect(res.json).toHaveBeenCalledWith({
      status: 'nok',
      error_code: RequestError.PLAYER_NAME_NOT_FOUND 
    })
  })

  it('returns 400 when city_name is missing', async () => {
    req.body = {
      player_name: 'alice',
      faction_code: 'the_confederation'
    }
    await signupHandler(req as unknown as Request, res as unknown as Response, next as NextFunction)
    expect(res.status).toHaveBeenCalledWith(400)
    expect(res.json).toHaveBeenCalledWith({
      status: 'nok',
      error_code: RequestError.CITY_NAME_NOT_FOUND 
    })
  })

  it('returns 400 when faction_code is missing', async () => {
    req.body = {
      player_name: 'alice',
      city_name: 'Aliceton'
    }
    await signupHandler(req as unknown as Request, res as unknown as Response, next as NextFunction)
    expect(res.status).toHaveBeenCalledWith(400)
    expect(res.json).toHaveBeenCalledWith({
      status: 'nok',
      error_code: RequestError.FACTION_CODE_NOT_FOUND
    })
  })

  it('calls next with error when signupAuth throws', async () => {
    const error = new Error('signup error')
    vi.mocked(signupAuth).mockRejectedValue(error)
    await signupHandler(req as unknown as Request, res as unknown as Response, next as NextFunction)
    expect(next).toHaveBeenCalledWith(error)
  })

  it('returns player_id and city_id on success', async () => {
    await signupHandler(req as unknown as Request, res as unknown as Response, next as NextFunction)
    expect(signupAuth).toHaveBeenCalledWith({
      player_name: 'alice',
      city_name: 'Aliceton',
      faction_code: 'the_confederation',
      password: 'a strong password'
    })
    expect(res.status).toHaveBeenCalledWith(200)
    expect(res.send).toHaveBeenCalledWith({
      status: 'ok',
      data: {
        player_id: 'p1',
        city_id: 'c1' 
      } 
    })
  })

  it('returns 400 when password is missing or not a string (slice 062)', async () => {
    req.body = {
      player_name: 'alice',
      city_name: 'Aliceton',
      faction_code: 'the_confederation',
      password: { $gt: '' }
    }
    await signupHandler(req as unknown as Request, res as unknown as Response, next as NextFunction)
    expect(res.status).toHaveBeenCalledWith(400)
    expect(res.json).toHaveBeenCalledWith({
      status: 'nok',
      error_code: RequestError.PASSWORD_NOT_FOUND
    })
    expect(signupAuth).not.toHaveBeenCalled()
  })

  it('answers 429 once the signup attempts are used up (slice 062)', async () => {
    tryConsume.mockReturnValue(false)
    await signupHandler(req as unknown as Request, res as unknown as Response, next as NextFunction)
    expect(res.status).toHaveBeenCalledWith(429)
    expect(res.json).toHaveBeenCalledWith({
      status: 'nok',
      error_code: RequestError.RATE_LIMITED
    })
    expect(tryConsume).toHaveBeenCalledWith(expect.objectContaining({
      key: 'http:auth:ip:203.0.113.7',
      max: 30 
    }))
    expect(signupAuth).not.toHaveBeenCalled()
  })
})
