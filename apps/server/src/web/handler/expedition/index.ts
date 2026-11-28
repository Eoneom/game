import {
  NextFunction, Request, Response
} from 'express'
import {
  ExpeditionEventChooseResponse,
  ExpeditionEventGetResponse,
  ExpeditionEventListResponse,
} from '@eoneom/api-client/src/endpoints/expedition/event'
import { resolveSiteEvent } from '#app/command/expedition/resolve'
import {
  buildExpeditionEventView,
  getExpeditionEvent,
  listPendingExpeditionEvents,
} from '#app/query/expedition/view'
import { ExpeditionError } from '#core/expedition/error'
import { isId } from '#shared/identification'
import { now } from '#shared/time'
import { getPlayerIdFromContext } from '#web/helpers'

const siteEventIdFrom = (req: Request): string => {
  const site_event_id = String(req.params.site_event_id ?? '')
  if (!isId(site_event_id)) {
    throw new Error(ExpeditionError.EVENT_NOT_FOUND)
  }
  return site_event_id
}

/** `GET /expedition/event` (slice 049): the viewer's pending site events. */
export const expeditionEventListHandler = async (
  _req: Request,
  res: Response<ExpeditionEventListResponse>,
  next: NextFunction
) => {
  try {
    const player_id = getPlayerIdFromContext(res)
    return res.json({
      status: 'ok',
      data: { events: await listPendingExpeditionEvents({ player_id }) },
    })
  } catch (err) {
    next(err)
  }
}

/** `GET /expedition/event/:site_event_id` (slice 049). */
export const expeditionEventGetHandler = async (
  req: Request,
  res: Response<ExpeditionEventGetResponse>,
  next: NextFunction
) => {
  try {
    const player_id = getPlayerIdFromContext(res)
    return res.json({
      status: 'ok',
      data: await getExpeditionEvent({
        player_id,
        site_event_id: siteEventIdFrom(req),
      }),
    })
  } catch (err) {
    next(err)
  }
}

/** `POST /expedition/event/:site_event_id/choose` (slice 049): resolves with the player's choice. */
export const expeditionEventChooseHandler = async (
  req: Request,
  res: Response<ExpeditionEventChooseResponse>,
  next: NextFunction
) => {
  try {
    const player_id = getPlayerIdFromContext(res)
    const choice_id = req.body?.choice_id
    if (typeof choice_id !== 'string' || choice_id.length === 0) {
      throw new Error(ExpeditionError.INVALID_CHOICE)
    }
    const { site_event } = await resolveSiteEvent({
      site_event_id: siteEventIdFrom(req),
      player_id,
      choice_id,
      by: 'player',
      at: now(),
    })
    return res.json({
      status: 'ok',
      data: await buildExpeditionEventView(site_event),
    })
  } catch (err) {
    next(err)
  }
}
