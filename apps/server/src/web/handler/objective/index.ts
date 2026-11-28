import {
  NextFunction,
  Request,
  Response
} from 'express'
import { ObjectiveOverviewResponse } from '@eoneom/api-client/src/endpoints/objective/overview'
import {
  OwnAchievementListResponse,
  PlayerAchievementListResponse,
  PlayerSetTitleResponse
} from '@eoneom/api-client/src/endpoints/objective/achievement'
import {
  ObjectiveClaimAllResponse,
  ObjectiveClaimResponse,
  ObjectiveRerollResponse,
  ObjectiveSkipResponse
} from '@eoneom/api-client/src/endpoints/objective/claim'
import { getPlayerIdFromContext } from '#web/helpers'
import { evaluatePlayerObjectives } from '#app/command/objective/evaluate'
import {
  claimAllObjectives,
  claimObjective
} from '#app/command/objective/claim'
import { skipObjective } from '#app/command/objective/skip'
import { rerollTask } from '#app/command/objective/reroll'
import { setPlayerTitle } from '#app/command/objective/set-title'
import { getObjectiveOverview } from '#app/query/objective/overview'
import { listOwnAchievements } from '#app/query/objective/own-achievements'
import { listPublicAchievements } from '#app/query/objective/public-achievements'
import { PlayerError } from '#core/player/error'
import { isId } from '#shared/identification'
import { now } from '#shared/time'

/** `GET /objective` (slice 052): evaluates first, which self-heals any lost listener run, then reads the panel. */
export const objectiveOverviewHandler = async (
  _req: Request,
  res: Response<ObjectiveOverviewResponse>,
  next: NextFunction
) => {
  try {
    const player_id = getPlayerIdFromContext(res)
    const at = now()
    await evaluatePlayerObjectives({
      player_id,
      at,
    })
    return res.json({
      status: 'ok',
      data: await getObjectiveOverview({
        player_id,
        at,
      }),
    })
  } catch (err) {
    next(err)
  }
}

/** `GET /objective/achievement` (slice 052): the owner's view, private codes included. */
export const objectiveOwnAchievementsHandler = async (
  _req: Request,
  res: Response<OwnAchievementListResponse>,
  next: NextFunction
) => {
  try {
    const player_id = getPlayerIdFromContext(res)
    return res.json({
      status: 'ok',
      data: await listOwnAchievements({ player_id }),
    })
  } catch (err) {
    next(err)
  }
}

/** `GET /player/:player_id/achievement` (slice 052 contract for slice 054): public codes only. */
export const playerAchievementsHandler = async (
  req: Request,
  res: Response<PlayerAchievementListResponse>,
  next: NextFunction
) => {
  try {
    getPlayerIdFromContext(res)
    const player_id = String(req.params.player_id ?? '')
    if (!isId(player_id)) {
      throw new Error(PlayerError.NOT_FOUND)
    }
    const data = await listPublicAchievements({ player_id })
    return res.json({
      status: 'ok',
      data: {
        player_id,
        ...data,
      },
    })
  } catch (err) {
    if (err instanceof Error && err.message === PlayerError.NOT_FOUND) {
      return res.status(404).json({
        status: 'nok',
        error_code: PlayerError.NOT_FOUND,
      })
    }
    next(err)
  }
}

export const objectiveClaimHandler = async (
  req: Request,
  res: Response<ObjectiveClaimResponse>,
  next: NextFunction
) => {
  try {
    const player_id = getPlayerIdFromContext(res)
    return res.json({
      status: 'ok',
      data: await claimObjective({
        player_id,
        objective_id: req.body?.objective_id,
        city_id: req.body?.city_id,
        at: now(),
      }),
    })
  } catch (err) {
    next(err)
  }
}

export const objectiveClaimAllHandler = async (
  req: Request,
  res: Response<ObjectiveClaimAllResponse>,
  next: NextFunction
) => {
  try {
    const player_id = getPlayerIdFromContext(res)
    return res.json({
      status: 'ok',
      data: await claimAllObjectives({
        player_id,
        city_id: req.body?.city_id,
        at: now(),
      }),
    })
  } catch (err) {
    next(err)
  }
}

export const objectiveSkipHandler = async (
  req: Request,
  res: Response<ObjectiveSkipResponse>,
  next: NextFunction
) => {
  try {
    const player_id = getPlayerIdFromContext(res)
    return res.json({
      status: 'ok',
      data: await skipObjective({
        player_id,
        objective_id: req.body?.objective_id,
        at: now(),
      }),
    })
  } catch (err) {
    next(err)
  }
}

export const objectiveRerollHandler = async (
  req: Request,
  res: Response<ObjectiveRerollResponse>,
  next: NextFunction
) => {
  try {
    const player_id = getPlayerIdFromContext(res)
    return res.json({
      status: 'ok',
      data: await rerollTask({
        player_id,
        objective_id: req.body?.objective_id,
        at: now(),
      }),
    })
  } catch (err) {
    next(err)
  }
}

/** `PUT /player/title` (slice 052). */
export const playerSetTitleHandler = async (
  req: Request,
  res: Response<PlayerSetTitleResponse>,
  next: NextFunction
) => {
  try {
    const player_id = getPlayerIdFromContext(res)
    return res.json({
      status: 'ok',
      data: await setPlayerTitle({
        player_id,
        achievement_code: req.body?.achievement_code ?? null,
      }),
    })
  } catch (err) {
    next(err)
  }
}
