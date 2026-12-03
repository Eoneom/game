import { RequestError } from '@eoneom/api-client'
import {
  NextFunction, Request, Response
} from 'express'
import {
  TroopReorderQueueRequest, TroopReorderQueueResponse
} from '@eoneom/api-client/src/endpoints/troop/reorder-queue'
import {
  getPlayerIdFromContext, getQueueItemIdsFromBody
} from '#web/helpers'
import { reorderTroopRecruitQueue } from '#command/troop/reorder-queue'

export const troopReorderQueueHandler = async (
  req: Request,
  res: Response<TroopReorderQueueResponse>,
  next: NextFunction
) => {
  const body = req.body as Partial<TroopReorderQueueRequest>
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
    await reorderTroopRecruitQueue({
      player_id,
      city_id,
      queue_item_ids,
    })

    const response: TroopReorderQueueResponse = { status: 'ok' }
    return res.json(response)
  } catch (err) {
    next(err)
  }
}
