import { RequestError } from '@eoneom/api-client'
import {
  NextFunction, Request, Response
} from 'express'
import {
  DefenseReorderQueueRequest, DefenseReorderQueueResponse
} from '@eoneom/api-client/src/endpoints/defense/reorder-queue'
import {
  getPlayerIdFromContext, getQueueItemIdsFromBody
} from '#web/helpers'
import { reorderDefenseBuildQueue } from '#command/defense/reorder-queue'

export const defenseReorderQueueHandler = async (
  req: Request,
  res: Response<DefenseReorderQueueResponse>,
  next: NextFunction
) => {
  const body = req.body as Partial<DefenseReorderQueueRequest>
  const city_id = body.city_id
  const queue_item_ids = getQueueItemIdsFromBody(body.queue_item_ids)

  if (!city_id) {
    return res.status(400).json({
      status: 'nok',
      error_code: RequestError.CITY_ID_NOT_FOUND
    })
  }

  if (!queue_item_ids) {
    return res.status(400).json({
      status: 'nok',
      error_code: RequestError.QUEUE_ITEM_IDS_NOT_FOUND
    })
  }

  try {
    const player_id = getPlayerIdFromContext(res)
    await reorderDefenseBuildQueue({
      player_id,
      city_id,
      queue_item_ids,
    })

    const response: DefenseReorderQueueResponse = { status: 'ok' }
    return res.json(response)
  } catch (err) {
    next(err)
  }
}
