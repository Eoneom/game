import {
  NextFunction, Request, Response
} from 'express'
import type {
  HordeDetailResponse,
  WorldEventGetResponse,
  WorldEventListResponse,
} from '@eoneom/api-client/src/endpoints/world-event/shared'
import {
  getHordeDetail,
  getWorldEvent,
  listWorldEvents,
} from '#app/query/world-event/overview'
import { WorldEventError } from '#core/world-event/error'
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

/** `GET /world-event` (slice 053): the public calendar. */
export const worldEventListHandler = async (
  _req: Request,
  res: Response<WorldEventListResponse>,
  next: NextFunction
) => {
  try {
    return res.json({
      status: 'ok',
      data: await listWorldEvents({
        player_id: getPlayerIdFromContext(res),
        at: now(),
      }),
    })
  } catch (err) {
    next(err)
  }
}

/** `GET /world-event/:world_event_id`. */
export const worldEventGetHandler = async (
  req: Request,
  res: Response<WorldEventGetResponse>,
  next: NextFunction
) => {
  try {
    return res.json({
      status: 'ok',
      data: await getWorldEvent({
        player_id: getPlayerIdFromContext(res),
        world_event_id: eventIdFrom(req),
        at: now(),
      }),
    })
  } catch (err) {
    next(err)
  }
}

/** `GET /world-event/:world_event_id/horde`. */
export const worldEventHordeHandler = async (
  req: Request,
  res: Response<HordeDetailResponse>,
  next: NextFunction
) => {
  try {
    return res.json({
      status: 'ok',
      data: await getHordeDetail({
        player_id: getPlayerIdFromContext(res),
        world_event_id: eventIdFrom(req),
      }),
    })
  } catch (err) {
    next(err)
  }
}
