import {
  NextFunction, Request, Response
} from 'express'
import type { AdminTerritoryRebuildResponse } from '@eoneom/api-client/src/endpoints/admin/territory'
import { rebuildTerritory } from '#app/command/territory/rebuild'

/** `POST /admin/territory/rebuild` (slice 065 §7): the whole table again from the settlements; idempotent. */
export const adminTerritoryRebuildHandler = async (
  _req: Request,
  res: Response<AdminTerritoryRebuildResponse>,
  next: NextFunction
) => {
  try {
    return res.json({
      status: 'ok',
      data: await rebuildTerritory(),
    })
  } catch (err) {
    next(err)
  }
}
