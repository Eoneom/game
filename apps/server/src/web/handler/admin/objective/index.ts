import {
  NextFunction,
  Request,
  Response
} from 'express'
import {
  AdminObjectiveGrantAchievementResponse,
  AdminObjectivePlayerResponse,
  AdminObjectiveRecomputeResponse,
  AdminObjectiveResetTasksResponse,
  AdminObjectiveStatsResponse
} from '@eoneom/api-client/src/endpoints/admin/objective'
import {
  adminGrantAchievement,
  adminRecomputeObjectives,
  adminResetTasks
} from '#app/command/objective/admin'
import {
  getAdminObjectivePlayer,
  getAdminObjectiveStats
} from '#app/query/objective/admin'
import { now } from '#shared/time'

/** `GET /admin/objective/player?name=` (slice 052). */
export const adminObjectivePlayerHandler = async (
  req: Request,
  res: Response<AdminObjectivePlayerResponse>,
  next: NextFunction
) => {
  try {
    return res.json({
      status: 'ok',
      data: await getAdminObjectivePlayer({ name: req.query.name }),
    })
  } catch (err) {
    next(err)
  }
}

/** `GET /admin/objective/stats` (slice 052). */
export const adminObjectiveStatsHandler = async (
  _req: Request,
  res: Response<AdminObjectiveStatsResponse>,
  next: NextFunction
) => {
  try {
    return res.json({
      status: 'ok',
      data: await getAdminObjectiveStats({ at: now() }),
    })
  } catch (err) {
    next(err)
  }
}

/** `POST /admin/objective/recompute` (slice 052). */
export const adminObjectiveRecomputeHandler = async (
  req: Request,
  res: Response<AdminObjectiveRecomputeResponse>,
  next: NextFunction
) => {
  try {
    return res.json({
      status: 'ok',
      data: await adminRecomputeObjectives({
        player_name: req.body?.player_name,
        rebuild_counters: req.body?.rebuild_counters === true,
        at: now(),
      }),
    })
  } catch (err) {
    next(err)
  }
}

/** `POST /admin/objective/grant-achievement` (slice 052). */
export const adminObjectiveGrantAchievementHandler = async (
  req: Request,
  res: Response<AdminObjectiveGrantAchievementResponse>,
  next: NextFunction
) => {
  try {
    return res.json({
      status: 'ok',
      data: await adminGrantAchievement({
        player_name: req.body?.player_name,
        code: req.body?.code,
        tier: req.body?.tier,
        at: now(),
      }),
    })
  } catch (err) {
    next(err)
  }
}

/** `POST /admin/objective/reset-tasks` (slice 052). */
export const adminObjectiveResetTasksHandler = async (
  req: Request,
  res: Response<AdminObjectiveResetTasksResponse>,
  next: NextFunction
) => {
  try {
    return res.json({
      status: 'ok',
      data: await adminResetTasks({
        player_name: req.body?.player_name,
        at: now(),
      }),
    })
  } catch (err) {
    next(err)
  }
}
