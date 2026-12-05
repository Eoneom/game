import { RequestError } from '@eoneom/api-client'
import {
  NextFunction,
  Request,
  Response
} from 'express'
import { TroopListResponse } from '@eoneom/api-client/src/endpoints/troop/list/shared'
import { withGuildInfo } from '#web/handler/guild/exclusive-info'
import { getPlayerIdFromContext } from '#web/helpers'
import { TroopListQuery } from '#query/troop/list'
import { troopListResponseMapper } from '#web/handler/troop/list/mapper'

export const troopListOutpostHandler = async (
  req: Request<{ outpost_id: string }>,
  res: Response<TroopListResponse>,
  next: NextFunction
) => {
  const outpost_id = req.params.outpost_id
  if (!outpost_id) {
    return res.status(400).json({
      status: 'nok',
      error_code: RequestError.OUTPOST_ID_NOT_FOUND
    })
  }

  try {
    const player_id = getPlayerIdFromContext(res)
    const result = await new TroopListQuery().run({
      player_id,
      location: {
        type: 'outpost',
        outpost_id
      },
    })
    const response = troopListResponseMapper(result)

    return res.json({
      status: 'ok',
      data: {
        ...response,
        // Slice 056: guild badge and dormancy of the exclusives.
        troops: await withGuildInfo({
          player_id,
          kind: 'troop',
          entries: response.troops,
        }),
      }
    })
  } catch (err) {
    next(err)
  }
}


