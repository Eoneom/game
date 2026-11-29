import { RequestError } from '@eoneom/api-client'
import {
  NextFunction, Request, Response
} from 'express'
import { Factory } from '#adapter/factory'

/** HTTP rate limits (slice 062), in real time. */
export const AUTH_NAME_LIMIT = {
  max: 10,
  window_ms: 15 * 60 * 1000
}
export const AUTH_IP_LIMIT = {
  max: 30,
  window_ms: 60 * 60 * 1000
}
export const API_LIMIT = {
  max: 300,
  window_ms: 60 * 1000
}

type ClientRequest = { ip?: string, socket?: { remoteAddress?: string } }

const clientIp = (req: ClientRequest): string => req.ip ?? req.socket?.remoteAddress ?? 'unknown'

/** One login or signup attempt: 30 per hour per IP and 10 per 15 min per player name. */
export function consumeAuthAttempt(req: ClientRequest, player_name: string): boolean {
  const limiter = Factory.getRateLimiter()
  if (!limiter.tryConsume({
    key: `http:auth:ip:${clientIp(req)}`,
    ...AUTH_IP_LIMIT
  })) {
    return false
  }
  return limiter.tryConsume({
    key: `http:auth:name:${player_name.trim().toLowerCase()}`,
    ...AUTH_NAME_LIMIT
  })
}

/** One API request of a logged-in player: 300 per minute. */
export function consumeApiRequestForPlayer(player_id: string): boolean {
  return Factory.getRateLimiter().tryConsume({
    key: `http:api:player:${player_id}`,
    ...API_LIMIT
  })
}

/** One API request without a valid session: 300 per minute per IP. */
export function consumeApiRequestForIp(req: ClientRequest): boolean {
  return Factory.getRateLimiter().tryConsume({
    key: `http:api:ip:${clientIp(req)}`,
    ...API_LIMIT
  })
}

export const sendRateLimited = (res: Response): void => {
  res.status(429).json({
    status: 'nok',
    error_code: RequestError.RATE_LIMITED
  })
}

/**
 * Requests that carry no session token are counted per IP; the others are counted per player once `authMiddleware`
 * has resolved the token (or per IP when it fails).
 */
export const anonymousRateLimitMiddleware = (req: Request, res: Response, next: NextFunction): void => {
  if (req.headers.authorization) {
    next()
    return
  }
  if (!consumeApiRequestForIp(req)) {
    sendRateLimited(res)
    return
  }
  next()
}
