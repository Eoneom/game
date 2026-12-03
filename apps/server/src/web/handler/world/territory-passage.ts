import {
  NextFunction, Request, Response
} from 'express'
import type { WorldTerritoryPassageResponse } from '@eoneom/api-client/src/endpoints/world/territory-passage'
import { TerritoryPassagePositionQuery } from '#query/world/territory-passage'
import { getPlayerIdFromContext } from '#web/helpers'

/** `GET /world/territory/passage/:movement_id` (slice 065 §4): « Voir sur la carte » of a passage alert. */
export const worldTerritoryPassageHandler = async (
  req: Request,
  res: Response<WorldTerritoryPassageResponse>,
  next: NextFunction
) => {
  try {
    const player_id = getPlayerIdFromContext(res)
    const data = await new TerritoryPassagePositionQuery().run({
      player_id,
      movement_id: String(req.params.movement_id ?? ''),
    })
    return res.json({
      status: 'ok',
      data,
    })
  } catch (err) {
    next(err)
  }
}
