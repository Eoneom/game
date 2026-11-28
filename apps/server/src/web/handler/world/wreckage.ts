import {
  NextFunction, Request, Response
} from 'express'
import { WorldWreckageResponse } from '@eoneom/api-client/src/endpoints/world/wreckage'
import { WorldWreckageQuery } from '#query/world/wreckage'
import { getPlayerIdFromContext } from '#web/helpers'

/** `GET /world/wreckage` (slice 048): the viewer's known wreckage. */
export const worldWreckageHandler = async (
  _req: Request,
  res: Response<WorldWreckageResponse>,
  next: NextFunction
) => {
  try {
    const player_id = getPlayerIdFromContext(res)
    const data = await new WorldWreckageQuery().run({ player_id })
    return res.json({
      status: 'ok',
      data
    })
  } catch (err) {
    next(err)
  }
}
