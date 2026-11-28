import {
  NextFunction, Request, Response
} from 'express'
import type {
  AdminRelicActionResponse,
  AdminRelicsResponse,
} from '@eoneom/api-client/src/endpoints/admin/relics'
import {
  adminAssignRelic,
  adminAwakenRelic,
  adminReleaseRelic,
  adminResetRelic,
} from '#app/command/relic/admin'
import {
  buildAdminRelicCopy,
  listAdminRelics,
} from '#app/query/relic/admin'
import { RelicError } from '#core/relic/error'
import type { RelicCopyRecord } from '#core/relic/type'
import { isId } from '#shared/identification'
import { now } from '#shared/time'

const copyIdFrom = (req: Request): string => {
  const copy_id = String(req.params.copy_id ?? '')
  if (!isId(copy_id)) {
    throw new Error(RelicError.NOT_FOUND)
  }
  return copy_id
}

/** `GET /admin/relics` (slice 050): all the copies with holders, cities, cooldowns, effects, rebuilds and studies. */
export const adminRelicsListHandler = async (
  _req: Request,
  res: Response<AdminRelicsResponse>,
  next: NextFunction
) => {
  try {
    return res.json({
      status: 'ok',
      data: { copies: await listAdminRelics({ at: now() }) },
    })
  } catch (err) {
    next(err)
  }
}

const actionHandler = (run: (req: Request, at: number) => Promise<RelicCopyRecord>) => async (
  req: Request,
  res: Response<AdminRelicActionResponse>,
  next: NextFunction
) => {
  try {
    const at = now()
    const copy = await run(req, at)
    return res.json({
      status: 'ok',
      data: { copy: await buildAdminRelicCopy(copy, at) },
    })
  } catch (err) {
    next(err)
  }
}

/** `POST /admin/relics/:copy_id/release`: dispersal. */
export const adminRelicReleaseHandler = actionHandler((req, at) => adminReleaseRelic({
  copy_id: copyIdFrom(req),
  at,
}))

/** `POST /admin/relics/:copy_id/assign { city_id }`: an unclaimed copy to that city's owner (limits ignored). */
export const adminRelicAssignHandler = actionHandler((req, at) => {
  const city_id = req.body?.city_id
  if (typeof city_id !== 'string' || !isId(city_id)) {
    throw new Error(RelicError.INVALID_TRANSFER_TARGET)
  }
  return adminAssignRelic({
    copy_id: copyIdFrom(req),
    city_id,
    at,
  })
})

/** `POST /admin/relics/:copy_id/reset`: cooldowns cleared, effects ended. */
export const adminRelicResetHandler = actionHandler(req => adminResetRelic({ copy_id: copyIdFrom(req) }))

/** `POST /admin/relics/:copy_id/awaken`. */
export const adminRelicAwakenHandler = actionHandler((req, at) => adminAwakenRelic({
  copy_id: copyIdFrom(req),
  at,
}))
