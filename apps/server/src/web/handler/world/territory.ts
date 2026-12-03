import {
  NextFunction, Request, Response
} from 'express'
import type { WorldTerritoryResponse } from '@eoneom/api-client/src/endpoints/world/territory'
import { WorldError } from '#core/world/error'
import { WorldTerritoryQuery } from '#query/world/territory'
import { getPlayerIdFromContext } from '#web/helpers'
import { parseIntegerParam } from '#web/handler/world/query-number'

/** `GET /world/territory` (slice 065 §6): visible claimed cells in bounds, run-length encoded by row. */
export const worldTerritoryHandler = async (
  req: Request,
  res: Response<WorldTerritoryResponse>,
  next: NextFunction
) => {
  const min_x = parseIntegerParam(req.query.min_x)
  const max_x = parseIntegerParam(req.query.max_x)
  const min_y = parseIntegerParam(req.query.min_y)
  const max_y = parseIntegerParam(req.query.max_y)

  if (min_x === null || max_x === null || min_y === null || max_y === null) {
    return res.status(400).json({
      status: 'nok',
      error_code: WorldError.INVALID_BOUNDS
    })
  }

  try {
    const player_id = getPlayerIdFromContext(res)
    const data = await new WorldTerritoryQuery().run({
      player_id,
      min_x,
      max_x,
      min_y,
      max_y,
    })
    return res.json({
      status: 'ok',
      data,
    })
  } catch (err) {
    next(err)
  }
}
