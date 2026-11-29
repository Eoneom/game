import { RequestError } from '@eoneom/api-client'
import {
  NextFunction,
  Request,
  Response
} from 'express'

import { LogoutResponse } from '@eoneom/api-client/src/endpoints/player/logout'
import { logoutAuth } from '#command/auth/logout'
import { readSessionToken } from '#web/middleware/auth'

export const logoutHandler = async (
  req: Request,
  res: Response<LogoutResponse>,
  next: NextFunction
) => {
  const token = readSessionToken(req)
  if (!token) {
    return res.status(401).json({
      status: 'nok',
      error_code: RequestError.TOKEN_NOT_FOUND
    })
  }

  try {
    await logoutAuth({ token })
    return res.status(200).send({ status: 'ok' })
  } catch (err) {
    next(err)
  }
}
