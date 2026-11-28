import {
  NextFunction, Request, Response
} from 'express'
import type { AdminWorldResponse } from '@eoneom/api-client/src/endpoints/admin/world'
import { getAdminWorld } from '#app/query/world/admin'

/** `GET /admin/world` (slice 055): seed, generator version and proportions; the page draws the preview itself. */
export const adminWorldHandler = async (
  _req: Request,
  res: Response<AdminWorldResponse>,
  next: NextFunction
) => {
  try {
    return res.json({
      status: 'ok',
      data: await getAdminWorld(),
    })
  } catch (err) {
    next(err)
  }
}
