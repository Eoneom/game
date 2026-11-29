import { RequestError } from '@eoneom/api-client'
import {
  NextFunction, Request, Response
} from 'express'
import {
  LoginRequest, LoginResponse
} from '@eoneom/api-client/src/endpoints/player/login'
import { loginAuth } from '#command/auth/login'
import { consumeAuthAttempt } from '#web/middleware/rate-limit'

export const loginHandler = async (
  req: Request<LoginRequest>,
  res: Response<LoginResponse>,
  next: NextFunction
) => {
  const player_name = req.body?.player_name
  if (typeof player_name !== 'string' || !player_name) {
    return res.status(400).json({
      status: 'nok',
      error_code: RequestError.PLAYER_NAME_NOT_FOUND
    })
  }

  const password = req.body?.password
  if (typeof password !== 'string' || !password) {
    return res.status(400).json({
      status: 'nok',
      error_code: RequestError.PASSWORD_NOT_FOUND
    })
  }

  if (!consumeAuthAttempt(req, player_name)) {
    return res.status(429).json({
      status: 'nok',
      error_code: RequestError.RATE_LIMITED
    })
  }

  try {
    const { token } = await loginAuth({
      player_name,
      password
    })

    return res.status(200).send({
      status: 'ok',
      data: { token }
    })
  } catch (err) {
    next(err)
  }
}
