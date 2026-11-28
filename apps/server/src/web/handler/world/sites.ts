import {
  NextFunction, Request, Response
} from 'express'
import { WorldSitesResponse } from '@eoneom/api-client/src/endpoints/world/sites'
import { WorldSitesQuery } from '#query/world/sites'
import { getPlayerIdFromContext } from '#web/helpers'

/** `GET /world/sites` (slice 049): every site visible to the viewer. */
export const worldSitesHandler = async (
  _req: Request,
  res: Response<WorldSitesResponse>,
  next: NextFunction
) => {
  try {
    const player_id = getPlayerIdFromContext(res)
    const data = await new WorldSitesQuery().run({ player_id })
    return res.json({
      status: 'ok',
      data,
    })
  } catch (err) {
    next(err)
  }
}
