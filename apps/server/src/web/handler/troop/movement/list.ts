import {
  NextFunction, Request, Response
} from 'express'
import {
  TroopListMovementResponse,
  TroopListMovementDataResponse
} from '@eoneom/api-client/src/endpoints/troop/movement/list'
import { getPlayerIdFromContext } from '#web/helpers'
import {
  TroopMovementListQuery,
  TroopMovementListQueryResponse
} from '#query/troop/movement/list'

export const troopListMovementHandler = async (
  req: Request,
  res: Response<TroopListMovementResponse>,
  next: NextFunction
) => {
  try {
    const player_id = getPlayerIdFromContext(res)
    const result = await new TroopMovementListQuery().run({ player_id })
    const response = response_mapper(result)

    return res.json({
      status: 'ok',
      data: response
    })
  } catch (err) {
    next(err)
  }
}

const response_mapper = ({ movements }: TroopMovementListQueryResponse): TroopListMovementDataResponse => {
  const response_movements: TroopListMovementDataResponse['movements'] = movements.map(({
    movement,
    arrive_at,
    battle_id,
    troops,
    expedition,
    leg,
  }) => {
    return {
      id: movement.id,
      action: movement.action,
      kind: movement.getKind(),
      origin: {
        x: movement.origin.x,
        y: movement.origin.y
      },
      destination: {
        x: movement.destination.x,
        y: movement.destination.y
      },
      path: leg.path,
      departure_at: movement.started_at,
      arrive_at,
      leg_departure_at: leg.leg_departure_at,
      leg_start_index: leg.leg_start_index,
      paused_until: leg.paused_until,
      target_movement_id: leg.target_movement_id,
      controls: leg.controls,
      battle_id,
      route_id: movement.route_id,
      resources: {
        plastic: movement.resources.plastic,
        mushroom: movement.resources.mushroom,
        plasma: movement.resources.plasma,
        water: movement.resources.water
      },
      troops: troops.map(troop => ({
        code: troop.code,
        count: troop.count
      })),
      site: expedition?.site ?? null,
      site_event: expedition?.site_event ?? null,
    }
  })

  return { movements: response_movements }
}
