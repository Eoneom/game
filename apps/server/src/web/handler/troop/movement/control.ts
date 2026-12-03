import { RequestError } from '@eoneom/api-client'
import type {
  NextFunction,
  Request,
  Response,
} from 'express'
import type {
  TroopMovementHaltResponse,
  TroopMovementRedirectResponse,
} from '@eoneom/api-client/src/endpoints/troop/movement/control'
import {
  haltTroopMovement,
  redirectTroopMovement,
} from '#app/command/troop/movement/control'
import { isCombatStrategy } from '#core/combat/value/combat-strategy'
import { isStance } from '#core/expedition/constant/stance'
import { MovementAction } from '#core/troop/constant/movement-action'
import { pathWaypoints } from '#core/world/path/encoding'
import type { Coordinates } from '#core/world/value/coordinates'
import { getPlayerIdFromContext } from '#web/helpers'

const parseCoordinates = (value: unknown): Coordinates | undefined => {
  if (!value || typeof value !== 'object') {
    return undefined
  }
  const {
    x, y,
  } = value as { x?: unknown, y?: unknown }
  return Number.isInteger(x) && Number.isInteger(y)
    ? {
      x: x as number,
      y: y as number,
    }
    : undefined
}

const ACTIONS = new Set<string>(Object.values(MovementAction))

/** `POST /troop/movement/:movement_id/halt` (slice 068 §3). */
export const troopMovementHaltHandler = async (
  req: Request,
  res: Response<TroopMovementHaltResponse>,
  next: NextFunction
) => {
  const movement_id = req.params.movement_id
  if (!movement_id) {
    return res.status(400).json({
      status: 'nok',
      error_code: RequestError.MOVEMENT_ID_NOT_FOUND,
    })
  }
  try {
    const player_id = getPlayerIdFromContext(res)
    const result = await haltTroopMovement({
      player_id,
      movement_id: String(movement_id),
    })
    return res.json({
      status: 'ok',
      data: result,
    })
  } catch (err) {
    next(err)
  }
}

/** `POST /troop/movement/:movement_id/redirect`: « Modifier » (slice 068 §5). */
export const troopMovementRedirectHandler = async (
  req: Request,
  res: Response<TroopMovementRedirectResponse>,
  next: NextFunction
) => {
  const movement_id = req.params.movement_id
  if (!movement_id) {
    return res.status(400).json({
      status: 'nok',
      error_code: RequestError.MOVEMENT_ID_NOT_FOUND,
    })
  }
  const body = (req.body ?? {}) as Record<string, unknown>
  const action = typeof body.action === 'string' && ACTIONS.has(body.action) ? body.action as MovementAction : undefined
  const destination = parseCoordinates(body.destination)
  if (!destination && action !== MovementAction.INTERCEPT) {
    return res.status(400).json({
      status: 'nok',
      error_code: RequestError.DESTINATION_NOT_FOUND,
    })
  }
  try {
    const player_id = getPlayerIdFromContext(res)
    const result = await redirectTroopMovement({
      player_id,
      movement_id: String(movement_id),
      ...(destination ? { destination } : {}),
      ...(action ? { action } : {}),
      ...(isCombatStrategy(body.combat_strategy) ? { combat_strategy: body.combat_strategy } : {}),
      ...(isStance(body.site_stance) ? { site_stance: body.site_stance } : {}),
      ...(typeof body.target_movement_id === 'string' ? { target_movement_id: body.target_movement_id } : {}),
    })
    return res.json({
      status: 'ok',
      data: {
        movement_id: result.movement_id,
        arrive_at: result.arrive_at,
        path: pathWaypoints(result.path).map(cell => [
          cell.x,
          cell.y,
        ]),
        ...(result.meeting ? { meeting: result.meeting } : {}),
      },
    })
  } catch (err) {
    next(err)
  }
}
