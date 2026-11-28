import {
  NextFunction,
  Request,
  Response
} from 'express'
import { PlayerProfileResponse } from '@eoneom/api-client/src/endpoints/player/profile'
import { getPlayerIdFromContext } from '#web/helpers'
import { PlayerProfileQuery } from '#query/player/profile'
import { PlayerError } from '#core/player/error'

/** Profiles change at most once a minute for the viewer: no server cache, the browser may reuse one for 60 s. */
const PLAYER_PROFILE_CACHE_CONTROL = 'private, max-age=60'

export const playerProfileHandler = async (
  req: Request,
  res: Response<PlayerProfileResponse>,
  next: NextFunction
) => {
  try {
    const viewer_id = getPlayerIdFromContext(res)
    const data = await new PlayerProfileQuery().run({
      viewer_id,
      player_id: String(req.params.player_id ?? ''),
    })

    res.setHeader('Cache-Control', PLAYER_PROFILE_CACHE_CONTROL)
    return res.json({
      status: 'ok',
      data
    })
  } catch (err) {
    if (err instanceof Error && err.message === PlayerError.NOT_FOUND) {
      return res.status(404).json({
        status: 'nok',
        error_code: PlayerError.NOT_FOUND
      })
    }
    next(err)
  }
}
