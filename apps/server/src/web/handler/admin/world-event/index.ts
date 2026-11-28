import {
  NextFunction, Request, Response
} from 'express'
import type {
  AdminHordePreviewResponse,
  AdminWorldEventResponse,
  AdminWorldEventSchedulerResponse,
  AdminWorldEventsResponse,
} from '@eoneom/api-client/src/endpoints/admin/world-events'
import {
  adminCancelWorldEvent,
  adminCreateWorldEvent,
  adminEndWorldEventNow,
  adminSetWorldEventScheduler,
  adminStartWorldEventNow,
  type AdminCreateWorldEventInput,
} from '#app/command/world-event/admin'
import {
  adminWorldEventView,
  listAdminWorldEvents,
  previewHorde,
} from '#app/query/world-event/admin'
import {
  HORDE_MAX_DIFFICULTY, HORDE_MIN_DIFFICULTY 
} from '#core/world-event/constant/rules'
import { WorldEventError } from '#core/world-event/error'
import type { WorldEventRecord } from '#core/world-event/type'
import { isId } from '#shared/identification'
import { now } from '#shared/time'
import { getPlayerIdFromContext } from '#web/helpers'

const eventIdFrom = (req: Request): string => {
  const world_event_id = String(req.params.world_event_id ?? '')
  if (!isId(world_event_id)) {
    throw new Error(WorldEventError.NOT_FOUND)
  }
  return world_event_id
}

/** `GET /admin/world-event` (slice 053). */
export const adminWorldEventsListHandler = async (
  _req: Request,
  res: Response<AdminWorldEventsResponse>,
  next: NextFunction
) => {
  try {
    return res.json({
      status: 'ok',
      data: await listAdminWorldEvents(),
    })
  } catch (err) {
    next(err)
  }
}

const actionHandler = (run: (req: Request, res: Response, at: number) => Promise<WorldEventRecord>) => async (
  req: Request,
  res: Response<AdminWorldEventResponse>,
  next: NextFunction
) => {
  try {
    const event = await run(req, res, now())
    return res.json({
      status: 'ok',
      data: { event: await adminWorldEventView(event) },
    })
  } catch (err) {
    next(err)
  }
}

/** `POST /admin/world-event`: any code, time, region and parameters; `force` skips the overlap rules. */
export const adminWorldEventCreateHandler = actionHandler((req, res, at) => {
  const body = (req.body ?? {}) as AdminCreateWorldEventInput
  if (typeof body.code !== 'string') {
    throw new Error(WorldEventError.INVALID_SCHEDULE)
  }
  return adminCreateWorldEvent({
    input: body,
    admin_player_id: getPlayerIdFromContext(res),
    at,
  })
})

/** `POST /admin/world-event/:world_event_id/start-now`. */
export const adminWorldEventStartNowHandler = actionHandler((req, _res, at) => adminStartWorldEventNow({
  world_event_id: eventIdFrom(req),
  at,
}))

/** `POST /admin/world-event/:world_event_id/end-now`. */
export const adminWorldEventEndNowHandler = actionHandler((req, _res, at) => adminEndWorldEventNow({
  world_event_id: eventIdFrom(req),
  at,
}))

/** `POST /admin/world-event/:world_event_id/cancel`. */
export const adminWorldEventCancelHandler = actionHandler((req, _res, at) => adminCancelWorldEvent({
  world_event_id: eventIdFrom(req),
  at,
}))

/** `PUT /admin/world-event/scheduler { enabled }`. */
export const adminWorldEventSchedulerHandler = async (
  req: Request,
  res: Response<AdminWorldEventSchedulerResponse>,
  next: NextFunction
) => {
  try {
    const enabled = req.body?.enabled
    if (typeof enabled !== 'boolean') {
      throw new Error(WorldEventError.INVALID_SCHEDULE)
    }
    await adminSetWorldEventScheduler({ enabled })
    return res.json({
      status: 'ok',
      data: { enabled },
    })
  } catch (err) {
    next(err)
  }
}

/** `GET /admin/world-event/horde-preview?difficulty=`. */
export const adminWorldEventHordePreviewHandler = async (
  req: Request,
  res: Response<AdminHordePreviewResponse>,
  next: NextFunction
) => {
  try {
    const raw = req.query.difficulty === undefined ? 1 : Number(req.query.difficulty)
    if (!(raw >= HORDE_MIN_DIFFICULTY && raw <= HORDE_MAX_DIFFICULTY)) {
      throw new Error(WorldEventError.INVALID_SCHEDULE)
    }
    return res.json({
      status: 'ok',
      data: await previewHorde({ difficulty: raw }),
    })
  } catch (err) {
    next(err)
  }
}
