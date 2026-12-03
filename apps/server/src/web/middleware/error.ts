import { RequestError } from '@eoneom/api-client'
import { ErrorResponse } from '@eoneom/api-client/src/response'
import {
  NextFunction, Request, Response
} from 'express'
import { AppLogger } from '#app/port/logger'
import { CommunicationError } from '#core/communication/error'
import { TerritoryError } from '#core/territory/error'
import { isKnownErrorCode } from '#web/known-error-codes'

/** Domain errors answered with a specific HTTP status; every other known error keeps 200 + `nok`. */
const ERROR_HTTP_STATUS: Record<string, number> = {
  [CommunicationError.RATE_LIMITED]: 429,
  [RequestError.RATE_LIMITED]: 429,
  [RequestError.TOO_LARGE]: 413,
  [RequestError.INVALID_JSON]: 400,
  [RequestError.INTERNAL]: 500,
  // Slice 065.
  [TerritoryError.CELL_CLAIMED]: 400,
  [TerritoryError.PASSAGE_NOT_VISIBLE]: 404,
}

const errorHttpStatus = (error_code: string): number => ERROR_HTTP_STATUS[error_code] ?? 200

/** body-parser errors carry a `type` (`entity.too.large`, `entity.parse.failed`). */
const bodyParserErrorCode = (err: unknown): RequestError | null => {
  const type = (err as { type?: unknown } | null)?.type
  if (type === 'entity.too.large') {
    return RequestError.TOO_LARGE
  }
  if (type === 'entity.parse.failed' || type === 'encoding.unsupported' || type === 'charset.unsupported') {
    return RequestError.INVALID_JSON
  }
  return null
}

/**
 * Slice 062: only registered domain error codes reach the client; anything else is logged with its stack and answered
 * `internal:error` (HTTP 500), so internal messages (SQL, stack, file paths) never leak.
 */
export const createErrorMiddleware = (log: AppLogger) => {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  return (err: Error, req: Request, res: Response<ErrorResponse>, _next: NextFunction) => {
    const request_error = bodyParserErrorCode(err)
    let error_code: string
    if (request_error) {
      error_code = request_error
      log.warn('invalid request body', {
        error_code,
        method: req.method,
        path: req.path
      })
    } else if (isKnownErrorCode(err?.message)) {
      error_code = err.message
      log.warn('domain error', {
        error_code,
        method: req.method,
        path: req.path
      })
    } else {
      error_code = RequestError.INTERNAL
      log.error(err?.message ?? 'unknown error', {
        stack: err?.stack,
        method: req.method,
        path: req.path
      })
    }

    if (res.headersSent) {
      return
    }
    return res.status(errorHttpStatus(error_code)).json({
      status: 'nok',
      error_code
    })
  }
}
