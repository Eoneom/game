import { RequestError } from '@eoneom/api-client'
import type {
  NextFunction,
  Request,
  Response,
} from 'express'
import type {
  TroopDisbandResponse,
  TroopUpkeepResponse,
} from '@eoneom/api-client'
import { disbandTroops } from '#app/command/troop/disband'
import { getUpkeepView } from '#app/query/troop/upkeep'
import { getPlayerIdFromContext } from '#web/helpers'

/** `GET /troop/upkeep` (slice 077 §8). */
export const troopUpkeepHandler = async (
  _req: Request,
  res: Response<TroopUpkeepResponse>,
  next: NextFunction
) => {
  try {
    const player_id = getPlayerIdFromContext(res)
    return res.json({
      status: 'ok',
      data: await getUpkeepView({ player_id }),
    })
  } catch (err) {
    next(err)
  }
}

/** `POST /troop/disband` (slice 077 §3.4): « Démobiliser ». */
export const troopDisbandHandler = async (
  req: Request,
  res: Response<TroopDisbandResponse>,
  next: NextFunction
) => {
  const body = (req.body ?? {}) as { location?: { kind?: unknown, id?: unknown }, code?: unknown, count?: unknown }
  const kind = body.location?.kind
  const id = body.location?.id
  if ((kind !== 'city' && kind !== 'outpost') || typeof id !== 'string' || !id) {
    return res.status(400).json({
      status: 'nok',
      error_code: kind === 'outpost' ? RequestError.OUTPOST_ID_NOT_FOUND : RequestError.CITY_ID_NOT_FOUND,
    })
  }
  if (typeof body.code !== 'string' || !body.code) {
    return res.status(400).json({
      status: 'nok',
      error_code: RequestError.TROOP_CODE_NOT_FOUND,
    })
  }
  try {
    const player_id = getPlayerIdFromContext(res)
    return res.json({
      status: 'ok',
      data: await disbandTroops({
        player_id,
        location: {
          kind,
          id,
        },
        code: body.code,
        count: Number(body.count),
      }),
    })
  } catch (err) {
    next(err)
  }
}
