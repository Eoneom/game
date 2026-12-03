import type {
  NextFunction, Request, Response
} from 'express'
import { RequestError } from '@eoneom/api-client'
import { createErrorMiddleware } from './error'
import { CommunicationError } from '#core/communication/error'
import { AuthError } from '#core/auth/error'
import { TerritoryError } from '#core/territory/error'
import { TroopError } from '#core/troop/error'

describe('createErrorMiddleware', () => {
  const run = (error: Error) => {
    const res = {
      status: vi.fn().mockReturnThis(),
      json: vi.fn().mockReturnThis(),
    }
    const log = {
      error: vi.fn(),
      warn: vi.fn()
    }
    createErrorMiddleware(log as never)(error, {
      method: 'GET',
      path: '/x' 
    } as Request, res as unknown as Response, vi.fn() as NextFunction)
    return {
      res,
      log
    }
  }

  it('answers rate-limited errors with HTTP 429', () => {
    const { res } = run(new Error(CommunicationError.RATE_LIMITED))

    expect(res.status).toHaveBeenCalledWith(429)
    expect(res.json).toHaveBeenCalledWith({
      status: 'nok',
      error_code: CommunicationError.RATE_LIMITED
    })
  })

  it('keeps HTTP 200 for other domain errors', () => {
    const { res } = run(new Error(CommunicationError.BODY_INVALID))

    expect(res.status).toHaveBeenCalledWith(200)
  })

  it('sends the login error code as is (slice 062)', () => {
    const { res } = run(new Error(AuthError.INVALID_CREDENTIALS))

    expect(res.json).toHaveBeenCalledWith({
      status: 'nok',
      error_code: AuthError.INVALID_CREDENTIALS
    })
  })

  it('sends the detail of a known error (slice 068)', () => {
    const { res } = run(Object.assign(new Error(TroopError.MOVEMENT_CONTROL_NOT_ALLOWED), { detail: 'battle' }))

    expect(res.json).toHaveBeenCalledWith({
      status: 'nok',
      error_code: TroopError.MOVEMENT_CONTROL_NOT_ALLOWED,
      detail: 'battle',
    })
  })

  it('never sends the detail of an unknown error (slice 068)', () => {
    const { res } = run(Object.assign(new Error('boom'), { detail: 'secret' }))

    expect(res.json).toHaveBeenCalledWith({
      status: 'nok',
      error_code: RequestError.INTERNAL
    })
  })

  it('hides unknown errors behind internal:error and logs their stack (slice 062)', () => {
    const error = new Error('duplicate key value violates unique constraint "player_name_key"')
    const {
      res, log
    } = run(error)

    expect(res.status).toHaveBeenCalledWith(500)
    expect(res.json).toHaveBeenCalledWith({
      status: 'nok',
      error_code: RequestError.INTERNAL
    })
    expect(log.error).toHaveBeenCalledWith(error.message, expect.objectContaining({ stack: error.stack }))
  })

  it('maps body-parser errors to request codes (slice 062)', () => {
    const too_large = Object.assign(new Error('request entity too large'), { type: 'entity.too.large' })
    const invalid = Object.assign(new Error('Unexpected token'), { type: 'entity.parse.failed' })

    expect(run(too_large).res.status).toHaveBeenCalledWith(413)
    expect(run(too_large).res.json).toHaveBeenCalledWith({
      status: 'nok',
      error_code: RequestError.TOO_LARGE
    })
    expect(run(invalid).res.status).toHaveBeenCalledWith(400)
  })

  it('answers territory errors with 400 and 404 (slice 065)', () => {
    expect(run(new Error(TerritoryError.CELL_CLAIMED)).res.status).toHaveBeenCalledWith(400)
    const { res } = run(new Error(TerritoryError.PASSAGE_NOT_VISIBLE))
    expect(res.status).toHaveBeenCalledWith(404)
    expect(res.json).toHaveBeenCalledWith({
      status: 'nok',
      error_code: TerritoryError.PASSAGE_NOT_VISIBLE,
    })
  })
})
