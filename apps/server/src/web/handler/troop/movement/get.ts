import { RequestError } from '@eoneom/api-client'
import { movementPolyline } from '#core/world/path/encoding'
import {
  NextFunction, Request, Response
} from 'express'
import {
  TroopGetMovementResponse,
  TroopGetMovementDataResponse
} from '@eoneom/api-client/src/endpoints/troop/movement/get'
import { getPlayerIdFromContext } from '#web/helpers'
import {
  TroopMovementGetQuery,
  TroopMovementGetQueryResponse
} from '#query/troop/movement/get'

export const troopGetMovementHandler = async (
  req: Request,
  res: Response<TroopGetMovementResponse>,
  next: NextFunction
) => {
  const movement_id = req.params.movement_id
  if (!movement_id) {
    return res.status(400).json({
      status: 'nok',
      error_code: RequestError.MOVEMENT_ID_NOT_FOUND
    })
  }

  try {
    const player_id = getPlayerIdFromContext(res)
    const result = await new TroopMovementGetQuery().run({
      player_id,
      movement_id
    })
    const response = response_mapper(result)

    return res.json({
      status: 'ok',
      data: response
    })
  } catch (err) {
    next(err)
  }
}

const response_mapper = ({
  movement,
  troops,
  arrive_at,
  battle_id,
  expedition }: TroopMovementGetQueryResponse): TroopGetMovementDataResponse => {
  const response_movements: TroopGetMovementDataResponse = {
    action: movement.action,
    kind: movement.getKind(),
    battle_id,
    route_id: movement.route_id,
    combat_strategy: movement.combat_strategy,
    origin: {
      x: movement.origin.x,
      y: movement.origin.y
    },
    destination: {
      x: movement.destination.x,
      y: movement.destination.y
    },
    path: movementPolyline(movement),
    departure_at: movement.started_at,
    arrive_at,
    resources: {
      plastic: movement.resources.plastic,
      mushroom: movement.resources.mushroom,
      plasma: movement.resources.plasma,
      water: movement.resources.water },
    troops: troops.map((troop) => ({
      code: troop.code,
      count: troop.count
    })),
    site: expedition?.site ?? null,
    site_event: expedition?.site_event ?? null,
  }

  return response_movements
}
