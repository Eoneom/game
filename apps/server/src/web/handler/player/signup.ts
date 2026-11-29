import { RequestError } from '@eoneom/api-client'
import {
  NextFunction, Request, Response
} from 'express'
import {
  SignupRequest, SignupResponse
} from '@eoneom/api-client/src/endpoints/player/signup'
import { signupAuth } from '#command/auth/signup'
import { consumeAuthAttempt } from '#web/middleware/rate-limit'

export const signupHandler = async (
  req: Request<SignupRequest>,
  res: Response<SignupResponse>,
  next: NextFunction
) => {
  const player_name = req.body?.player_name
  if (typeof player_name !== 'string' || !player_name) {
    return res.status(400).json({
      status: 'nok',
      error_code: RequestError.PLAYER_NAME_NOT_FOUND
    })
  }

  const city_name = req.body.city_name
  if (typeof city_name !== 'string' || !city_name) {
    return res.status(400).json({
      status: 'nok',
      error_code: RequestError.CITY_NAME_NOT_FOUND
    })
  }

  const faction_code = req.body.faction_code
  if (typeof faction_code !== 'string' || !faction_code) {
    return res.status(400).json({
      status: 'nok',
      error_code: RequestError.FACTION_CODE_NOT_FOUND
    })
  }

  const password = req.body.password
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
    const {
      player_id,
      city_id
    } = await signupAuth({
      player_name,
      city_name,
      faction_code,
      password
    })
    return res.status(200).send({
      status: 'ok',
      data: {
        player_id,
        city_id
      }
    })
  } catch (err) {
    next(err)
  }
}
