import {
  NextFunction, Request, Response
} from 'express'
import type {
  ClearingLaunchResponse,
  ClearingOptionsResponse,
  HordeDetailResponse,
  WorldEventGetResponse,
  WorldEventListResponse,
} from '@eoneom/api-client/src/endpoints/world-event/shared'
import { launchClearing } from '#app/command/world-event/clearing'
import { getClearingOptions } from '#app/query/world-event/clearing-options'
import { CityError } from '#core/city/error'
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

const cityIdFrom = (value: unknown): string => {
  const city_id = String(value ?? '')
  if (!isId(city_id)) {
    throw new Error(CityError.NOT_FOUND)
  }
  return city_id
}

/** `GET /world-event/:world_event_id/clearing-options?city_id=` (slice 076): the targets an Ensemencement could protect. */
export const worldEventClearingOptionsHandler = async (
  req: Request,
  res: Response<ClearingOptionsResponse>,
  next: NextFunction
) => {
  try {
    return res.json({
      status: 'ok',
      data: await getClearingOptions({
        player_id: getPlayerIdFromContext(res),
        world_event_id: eventIdFrom(req),
        city_id: cityIdFrom(req.query.city_id),
        at: now(),
      }),
    })
  } catch (err) {
    next(err)
  }
}

/** `POST /world-event/:world_event_id/clearing` (slice 076): `{ city_id, target: { kind, id } }` → the Trouée and its cost. */
export const worldEventClearingHandler = async (
  req: Request,
  res: Response<ClearingLaunchResponse>,
  next: NextFunction
) => {
  try {
    const body = (req.body ?? {}) as { city_id?: unknown, target?: { kind?: unknown, id?: unknown } }
    const target = body.target && typeof body.target === 'object' ? body.target : {}
    if (typeof target.kind !== 'string' || typeof target.id !== 'string' || !isId(target.id)) {
      throw new Error(WorldEventError.CLEARING_TARGET_INVALID)
    }
    return res.json({
      status: 'ok',
      data: await launchClearing({
        player_id: getPlayerIdFromContext(res),
        world_event_id: eventIdFrom(req),
        city_id: cityIdFrom(body.city_id),
        target: {
          kind: target.kind,
          id: target.id,
        },
        at: now(),
      }),
    })
  } catch (err) {
    next(err)
  }
}
