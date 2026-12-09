import { RequestError } from '@eoneom/api-client'
import {
  NextFunction,
  Request,
  Response
} from 'express'
import {
  TroopMovementEstimateRequest,
  TroopMovementEstimateResponse
} from '@eoneom/api-client/src/endpoints/troop/movement/estimate'
import { TroopMovementEstimateQuery } from '#query/troop/movement/estimate'
import { movementUpkeep } from '#app/service/upkeep'
import { MovementAction } from '#core/troop/constant/movement-action'
import {
  getPlayerIdFromContext,
  getResourcesFromBody
} from '#web/helpers'

export const troopEstimateMovementHandler = async (
  req: Request<TroopMovementEstimateRequest>,
  res: Response<TroopMovementEstimateResponse>,
  next: NextFunction
) => {
  const origin = req.body.origin
  if (!origin) {
    return res.status(400).json({
      status: 'nok',
      error_code: RequestError.ORIGIN_NOT_FOUND
    })
  }

  const destination = req.body.destination
  const intercept = req.body.action === MovementAction.INTERCEPT
  if (!destination && !intercept) {
    return res.status(400).json({
      status: 'nok',
      error_code: RequestError.DESTINATION_NOT_FOUND
    })
  }

  const troop_codes = req.body.troop_codes
  if (!troop_codes) {
    return res.status(400).json({
      status: 'nok',
      error_code: RequestError.TROOP_CODES_NOT_FOUND
    })
  }

  try {
    const player_id = getPlayerIdFromContext(res)
    const {
      distance,
      speed,
      duration,
      transport_capacity,
      destination_capacity_exceeded,
      modifiers,
      site,
      path,
      route,
      crosses_foreign_territory,
      interception,
      intercept_error,
      regroup,
      attack_target,
      world_events,
    } = await new TroopMovementEstimateQuery().run({
      origin,
      ...(destination ? { destination } : {}),
      ...(typeof req.body.target_movement_id === 'string' ? { target_movement_id: req.body.target_movement_id } : {}),
      ...(typeof req.body.movement_id === 'string' ? { movement_id: req.body.movement_id } : {}),
      troop_codes,
      troops: req.body.troops,
      player_id,
      resources: getResourcesFromBody(req.body.resources),
      ...(req.body.action ? { action: req.body.action } : {}),
    })

    // Slice 077: the Upkeep of the units on campaign, and at home for comparison.
    const upkeep = await movementUpkeep({
      player_id,
      troops: Array.isArray(req.body.troops) ? req.body.troops : [],
      origin,
    })

    const response: TroopMovementEstimateResponse = {
      status: 'ok',
      data: {
        distance,
        path,
        route,
        speed,
        duration,
        transport_capacity,
        destination_capacity_exceeded,
        modifiers: {
          propulsion_level: modifiers.propulsion_level,
          non_combat_speed_multiplier: modifiers.non_combat_speed_multiplier,
          carrier_capacity_multiplier: modifiers.carrier_capacity_multiplier,
          // Slice 050: only sent when a relic changes the speed (« Bonus appliqués »).
          ...(modifiers.relic_speed_multiplier !== undefined && modifiers.relic_speed_multiplier !== 1
            ? { relic_speed_multiplier: modifiers.relic_speed_multiplier }
            : {}),
        },
        site,
        crosses_foreign_territory,
        interception,
        intercept_error,
        regroup,
        ...(attack_target ? { attack_target } : {}),
        ...upkeep,
        // Slice 076: the lines behind the world event duration factor (« Vent porteur : durée −20 % »).
        world_events: world_events ?? [],
      }
    }

    return res.status(200).json(response)
  } catch (err) {
    next(err)
  }
}
