import { RequestError } from '@eoneom/api-client'
import {
  NextFunction,
  Request,
  Response
} from 'express'
import {
  getPlayerIdFromContext,
  getResourcesFromBody
} from '#web/helpers'
import {
  TroopMovementCreateRequest,
  TroopMovementCreateResponse
} from '@eoneom/api-client/src/endpoints/troop/movement/create'
import { createTroopMovement } from '#app/command/troop/movement/create'
import { isStance } from '#core/expedition/constant/stance'
import { MovementAction } from '#core/troop/constant/movement-action'
import { isAttackMode } from '#core/occupation/constant'

export const troopCreateMovementHandler = async (
  req: Request<TroopMovementCreateRequest>,
  res: Response<TroopMovementCreateResponse>,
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
  if (!destination && req.body.action !== MovementAction.INTERCEPT) {
    return res.status(400).json({
      status: 'nok',
      error_code: RequestError.DESTINATION_NOT_FOUND
    })
  }

  const troops = req.body.troops
  if (!troops) {
    return res.status(400).json({
      status: 'nok',
      error_code: RequestError.TROOPS_NOT_FOUND
    })
  }

  const action = req.body.action
  if (!action) {
    return res.status(400).json({
      status: 'nok',
      error_code: RequestError.ACTION_NOT_FOUND
    })
  }

  try {
    const player_id = getPlayerIdFromContext(res)
    const {
      movement_id,
      deleted_outpost_id,
      meeting,
    } = await createTroopMovement({
      player_id,
      action,
      origin,
      ...(destination ? { destination } : {}),
      ...(typeof req.body.target_movement_id === 'string' ? { target_movement_id: req.body.target_movement_id } : {}),
      move_troops: troops,
      resources: getResourcesFromBody(req.body.resources),
      combat_strategy: req.body.combat_strategy,
      // Slice 070: « Piller » or « Occuper » toward a settlement (raid when omitted).
      ...(isAttackMode(req.body.attack_mode) ? { attack_mode: req.body.attack_mode } : {}),
      site_stance: isStance(req.body.site_stance) ? req.body.site_stance : undefined,
    })
    const response: TroopMovementCreateResponse = {
      status: 'ok',
      data: {
        movement_id,
        deleted_outpost_id,
        ...(meeting ? { meeting } : {}),
      }
    }

    return res.status(200).json(response)
  } catch (err) {
    next(err)
  }
}
