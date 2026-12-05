import { RequestError } from '@eoneom/api-client'
import { ErrorResponse } from '@eoneom/api-client/src/response'
import {
  NextFunction, Request, Response
} from 'express'
import { AppLogger } from '#app/port/logger'
import { BugReportError } from '#core/bug-report/error'
import { CommunicationError } from '#core/communication/error'
import { TerritoryError } from '#core/territory/error'
import { isKnownErrorCode } from '#web/known-error-codes'

/** Domain errors answered with a specific HTTP status; every other known error keeps 200 + `nok`. */
const ERROR_HTTP_STATUS: Record<string, number> = {
  [CommunicationError.RATE_LIMITED]: 429,
  // The bug report limit (slice 073): the same `request:rate-limited` code as `RequestError.RATE_LIMITED`.
  [BugReportError.RATE_LIMITED]: 429,
  [RequestError.TOO_LARGE]: 413,
  [RequestError.INVALID_JSON]: 400,
  [RequestError.INTERNAL]: 500,
  // Slice 065.
  [TerritoryError.CELL_CLAIMED]: 400,
  [TerritoryError.PASSAGE_NOT_VISIBLE]: 404,
}

const errorHttpStatus = (error_code: string): number => ERROR_HTTP_STATUS[error_code] ?? 200

/** A known domain error may carry a short string `detail` (slice 068: why a movement cannot be controlled). */
const errorDetail = (err: unknown): string | null => {
  const detail = (err as { detail?: unknown } | null)?.detail
  return typeof detail === 'string' && /^[a-z_:-]{1,64}$/.test(detail) ? detail : null
}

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
  return (err: Error, req: Request, res: Response<ErrorResponse>, _next: NextFunction) => {
    const request_error = bodyParserErrorCode(err)
    let error_code: string
    let detail: string | null = null
    if (request_error) {
      error_code = request_error
      log.warn('invalid request body', {
        error_code,
        method: req.method,
        path: req.path
      })
    } else if (isKnownErrorCode(err?.message)) {
      error_code = err.message
      detail = errorDetail(err)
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
    return res.status(errorHttpStatus(error_code)).json(detail
      ? {
        status: 'nok',
        error_code,
        detail,
      }
      : {
        status: 'nok',
        error_code
      })
  }
}
