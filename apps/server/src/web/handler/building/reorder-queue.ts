import { RequestError } from '@eoneom/api-client'
import {
  NextFunction, Request, Response
} from 'express'
import {
  BuildingReorderQueueRequest, BuildingReorderQueueResponse
} from '@eoneom/api-client/src/endpoints/building/reorder-queue'
import {
  getPlayerIdFromContext, getQueueItemIdsFromBody
} from '#web/helpers'
import { reorderBuildingUpgradeQueue } from '#command/building/reorder-queue'

export const buildingReorderQueueHandler = async (
  req: Request,
  res: Response<BuildingReorderQueueResponse>,
  next: NextFunction
) => {
  const body = req.body as Partial<BuildingReorderQueueRequest>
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
    await reorderBuildingUpgradeQueue({
      player_id,
      city_id,
      queue_item_ids,
    })

    const response: BuildingReorderQueueResponse = { status: 'ok' }
    return res.json(response)
  } catch (err) {
    next(err)
  }
}
