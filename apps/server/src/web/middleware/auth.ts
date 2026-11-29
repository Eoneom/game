import { RequestError } from '@eoneom/api-client'
import { authorizeAuth } from '#app/command/auth/authorize'
import { now } from '#shared/time'
import {
  NextFunction, Request, Response
} from 'express'
import {
  consumeApiRequestForIp,
  consumeApiRequestForPlayer,
  sendRateLimited
} from '#web/middleware/rate-limit'

/** The session token of the `Authorization` header: the raw token, or `Bearer <token>`. */
export const readSessionToken = (req: Request<unknown>): string | null => {
  const header = req.headers.authorization
  if (!header) {
    return null
  }
  const token = header.startsWith('Bearer ') ? header.slice('Bearer '.length) : header
  return token.trim() || null
}

export const authMiddleware = async (req: Request<unknown>, res: Response<unknown>, next: NextFunction) => {
  const token = readSessionToken(req)
  if (!token) {
    return res.status(401).json({
      status: 'nok',
      error_code: RequestError.TOKEN_NOT_FOUND
    })
  }
  let player_id: string
  try {
    ({ player_id } = await authorizeAuth({
      token,
      action_at: now()
    }))
  } catch (err) {
    // Unknown or expired tokens count against the IP, so guessing tokens is rate limited too (slice 062).
    if (!consumeApiRequestForIp(req as Request)) {
      return sendRateLimited(res)
    }
    return next(err)
  }

  if (!consumeApiRequestForPlayer(player_id)) {
    return sendRateLimited(res)
  }

  res.locals.player_id = player_id
  next()
}
