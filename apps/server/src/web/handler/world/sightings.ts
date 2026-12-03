import {
  NextFunction, Request, Response
} from 'express'
import { WorldSightingsResponse } from '@eoneom/api-client/src/endpoints/world/sightings'
import { WorldSightingsQuery } from '#query/world/sightings'
import { getPlayerIdFromContext } from '#web/helpers'

/** `GET /world/sightings` (slice 064 §7): foreign troops in the viewer's vision. */
export const worldSightingsHandler = async (
  _req: Request,
  res: Response<WorldSightingsResponse>,
  next: NextFunction
) => {
  try {
    const player_id = getPlayerIdFromContext(res)
    const data = await new WorldSightingsQuery().run({ player_id })
    return res.json({
      status: 'ok',
      data
    })
  } catch (err) {
    next(err)
  }
}
