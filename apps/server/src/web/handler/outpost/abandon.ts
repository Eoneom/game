import { RequestError } from '@eoneom/api-client'
import {
  NextFunction,
  Request,
  Response
} from 'express'
import { getPlayerIdFromContext } from '#web/helpers'
import { abandonOutpost } from '#app/command/outpost/abandon'
import { OutpostAbandonResponse } from '@eoneom/api-client/src/endpoints/outpost/abandon'

/** `POST /outpost/:outpost_id/abandon` (slice 058). */
export const outpostAbandonHandler = async (
  req: Request<{ outpost_id: string }>,
  res: Response<OutpostAbandonResponse>,
  next: NextFunction
) => {
  const outpost_id = req.params.outpost_id
  if (!outpost_id) {
    return res.status(400).json({
      status: 'nok',
      error_code: RequestError.OUTPOST_ID_NOT_FOUND
    })
  }

  try {
    const player_id = getPlayerIdFromContext(res)
    const result = await abandonOutpost({
      outpost_id,
      player_id
    })

    return res.status(200).json({
      status: 'ok',
      data: result
    })
  } catch (err) {
    next(err)
  }
}
