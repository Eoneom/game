import { RequestError } from '@eoneom/api-client'
import {
  NextFunction, Request, Response
} from 'express'
import type {
  TroopPostAmbushResponse,
  TroopPostExtendResponse,
  TroopPostListResponse,
  TroopPostMovementResponse,
} from '@eoneom/api-client/src/endpoints/troop/post'
import {
  advanceFromPost,
  extendPost,
  resumeFromPost,
  returnFromPost,
  setPostAmbush,
} from '#app/command/troop/post/actions'
import { isCombatStrategy } from '#core/combat/value/combat-strategy'
import { TroopPostListQuery } from '#query/troop/post/list'
import { isStance } from '#core/expedition/constant/stance'
import type { TroopCode } from '#core/troop/constant/code'
import type { Coordinates } from '#core/world/value/coordinates'
import { getPlayerIdFromContext } from '#web/helpers'

const parseCoordinates = (value: unknown): Coordinates | null => {
  if (!value || typeof value !== 'object') {
    return null
  }
  const {
    x, y
  } = value as { x?: unknown, y?: unknown }
  return Number.isInteger(x) && Number.isInteger(y) ? {
    x: x as number,
    y: y as number,
  } : null
}

const parseTroops = (value: unknown): { code: TroopCode, count: number }[] | undefined => {
  if (!Array.isArray(value)) {
    return undefined
  }
  return value
    .filter((entry): entry is { code: TroopCode, count: number } => Boolean(entry)
      && typeof entry.code === 'string'
      && Number.isInteger(entry.count)
      && entry.count > 0)
    .map(entry => ({
      code: entry.code,
      count: entry.count,
    }))
}

const postIdOf = (req: Request): string => String(req.params.post_id ?? '')

/** `GET /troop/post` (slices 064 / 068): the player's field posts. */
export const troopPostListHandler = async (
  _req: Request,
  res: Response<TroopPostListResponse>,
  next: NextFunction
) => {
  try {
    const player_id = getPlayerIdFromContext(res)
    const data = await new TroopPostListQuery().run({ player_id })
    return res.json({
      status: 'ok',
      data
    })
  } catch (err) {
    next(err)
  }
}

/** `POST /troop/post/:post_id/advance`: « Avancer vers… ». */
export const troopPostAdvanceHandler = async (
  req: Request,
  res: Response<TroopPostMovementResponse>,
  next: NextFunction
) => {
  const destination = parseCoordinates(req.body?.destination)
  if (!destination) {
    return res.status(400).json({
      status: 'nok',
      error_code: RequestError.DESTINATION_NOT_FOUND
    })
  }
  try {
    const player_id = getPlayerIdFromContext(res)
    const { movement_id } = await advanceFromPost({
      player_id,
      post_id: postIdOf(req),
      destination,
      troops: parseTroops(req.body?.troops),
      site_stance: isStance(req.body?.site_stance) ? req.body.site_stance : undefined,
    })
    return res.json({
      status: 'ok',
      data: { movement_id }
    })
  } catch (err) {
    next(err)
  }
}

/** `POST /troop/post/:post_id/return`: « Rentrer ». */
export const troopPostReturnHandler = async (
  req: Request,
  res: Response<TroopPostMovementResponse>,
  next: NextFunction
) => {
  try {
    const player_id = getPlayerIdFromContext(res)
    const { movement_id } = await returnFromPost({
      player_id,
      post_id: postIdOf(req),
      location_id: typeof req.body?.location_id === 'string' ? req.body.location_id : undefined,
    })
    return res.json({
      status: 'ok',
      data: { movement_id }
    })
  } catch (err) {
    next(err)
  }
}

/** `POST /troop/post/:post_id/extend`: « Prolonger ». */
export const troopPostExtendHandler = async (
  req: Request,
  res: Response<TroopPostExtendResponse>,
  next: NextFunction
) => {
  try {
    const player_id = getPlayerIdFromContext(res)
    const post = await extendPost({
      player_id,
      post_id: postIdOf(req),
    })
    return res.json({
      status: 'ok',
      data: {
        post: {
          id: post.id,
          expires_at: post.expires_at,
        }
      }
    })
  } catch (err) {
    next(err)
  }
}

/** `POST /troop/post/:post_id/resume`: « Reprendre » (slice 068 §4.3). */
export const troopPostResumeHandler = async (
  req: Request,
  res: Response<TroopPostMovementResponse>,
  next: NextFunction
) => {
  try {
    const player_id = getPlayerIdFromContext(res)
    const { movement_id } = await resumeFromPost({
      player_id,
      post_id: postIdOf(req),
    })
    return res.json({
      status: 'ok',
      data: { movement_id }
    })
  } catch (err) {
    next(err)
  }
}

/** `POST /troop/post/:post_id/ambush`: « Embuscade » on or off (slice 068 §7.1). */
export const troopPostAmbushHandler = async (
  req: Request,
  res: Response<TroopPostAmbushResponse>,
  next: NextFunction
) => {
  try {
    const player_id = getPlayerIdFromContext(res)
    const post = await setPostAmbush({
      player_id,
      post_id: postIdOf(req),
      enabled: req.body?.enabled === true,
      ...(isCombatStrategy(req.body?.combat_strategy) ? { combat_strategy: req.body.combat_strategy } : {}),
    })
    return res.json({
      status: 'ok',
      data: {
        post: {
          id: post.id,
          stance: post.stance,
          combat_strategy: post.combat_strategy,
        }
      }
    })
  } catch (err) {
    next(err)
  }
}
