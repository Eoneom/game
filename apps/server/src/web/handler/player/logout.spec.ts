import { RequestError } from '@eoneom/api-client'
import {
  vi, type MockInstance 
} from 'vitest'
import {
  Request, Response, NextFunction 
} from 'express'
import { logoutHandler } from './logout'
import { logoutAuth } from '#command/auth/logout'

vi.mock('#command/auth/logout')

type MockRes = {
  status: MockInstance
  json: MockInstance
  send: MockInstance
  locals: Record<string, unknown>
}

describe('logoutHandler', () => {
  let req: Partial<Request>
  let res: MockRes
  let next: MockInstance

  beforeEach(() => {
    vi.clearAllMocks()
    req = { headers: { authorization: 'Bearer token123' } }
    res = {
      status: vi.fn().mockReturnThis(),
      json: vi.fn().mockReturnThis(),
      send: vi.fn().mockReturnThis(),
      locals: {}
    }
    next = vi.fn()
    ;(logoutAuth as MockInstance).mockResolvedValue(undefined)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('answers 401 token:not-found when the authorization header is missing (slice 062)', async () => {
    req.headers = {}
    await logoutHandler(req as Request, res as unknown as Response, next as NextFunction)
    expect(res.status).toHaveBeenCalledWith(401)
    expect(res.json).toHaveBeenCalledWith({
      status: 'nok',
      error_code: RequestError.TOKEN_NOT_FOUND
    })
    expect(logoutAuth).not.toHaveBeenCalled()
  })

  it('strips the Bearer prefix', async () => {
    await logoutHandler(req as Request, res as unknown as Response, next as NextFunction)
    expect(logoutAuth).toHaveBeenCalledWith({ token: 'token123' })
  })

  it('calls next with error when logoutAuth throws', async () => {
    const error = new Error('logout error')
    ;(logoutAuth as MockInstance).mockRejectedValue(error)
    await logoutHandler(req as Request, res as unknown as Response, next as NextFunction)
    expect(next).toHaveBeenCalledWith(error)
  })

  it('returns ok on success', async () => {
    await logoutHandler(req as Request, res as unknown as Response, next as NextFunction)
    expect(res.status).toHaveBeenCalledWith(200)
    expect(res.send).toHaveBeenCalledWith({ status: 'ok' })
  })
})
