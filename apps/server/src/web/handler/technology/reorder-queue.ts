import { RequestError } from '@eoneom/api-client'
import {
  NextFunction, Request, Response
} from 'express'
import {
  TechnologyReorderQueueRequest, TechnologyReorderQueueResponse
} from '@eoneom/api-client/src/endpoints/technology/reorder-queue'
import {
  getPlayerIdFromContext, getQueueItemIdsFromBody
} from '#web/helpers'
import { reorderTechnologyResearchQueue } from '#command/technology/reorder-queue'

export const technologyReorderQueueHandler = async (
  req: Request,
  res: Response<TechnologyReorderQueueResponse>,
  next: NextFunction
) => {
  const queue_item_ids = getQueueItemIdsFromBody((req.body as Partial<TechnologyReorderQueueRequest>).queue_item_ids)

  if (!queue_item_ids) {
    return res.status(400).json({
      status: 'nok',
      error_code: RequestError.QUEUE_ITEM_IDS_NOT_FOUND
    })
  }

  try {
    const player_id = getPlayerIdFromContext(res)
    await reorderTechnologyResearchQueue({
      player_id,
      queue_item_ids,
    })

    const response: TechnologyReorderQueueResponse = { status: 'ok' }
    return res.json(response)
  } catch (err) {
    next(err)
  }
}
