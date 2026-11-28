import {
  NextFunction, Request, Response
} from 'express'
import type {
  AdminGuildActionResponse,
  AdminGuildsResponse,
} from '@eoneom/api-client/src/endpoints/admin/guilds'
import {
  adminClearGuildStrikes,
  adminResetGuildCooldown,
  adminResolveGuildJob,
} from '#app/command/guild/admin'
import { getAdminGuilds } from '#app/query/guild/admin'
import { GuildError } from '#core/guild/error'
import { PlayerError } from '#core/player/error'
import { isId } from '#shared/identification'

const param = (req: Request, name: string, error: string): string => {
  const value = String(req.params[name] ?? '')
  if (!isId(value)) {
    throw new Error(error)
  }
  return value
}

const ok = (res: Response<AdminGuildActionResponse>) => res.json({
  status: 'ok',
  data: { ok: true },
})

/** `GET /admin/guilds` (slice 056 §6). */
export const adminGuildsListHandler = async (_req: Request, res: Response<AdminGuildsResponse>, next: NextFunction) => {
  try {
    return res.json({
      status: 'ok',
      data: await getAdminGuilds(),
    })
  } catch (err) {
    next(err)
  }
}

/** `POST /admin/guilds/player/:player_id/reset-cooldown`. */
export const adminGuildResetCooldownHandler = async (req: Request, res: Response<AdminGuildActionResponse>, next: NextFunction) => {
  try {
    await adminResetGuildCooldown({ player_id: param(req, 'player_id', PlayerError.NOT_FOUND) })
    return ok(res)
  } catch (err) {
    next(err)
  }
}

/** `POST /admin/guilds/player/:player_id/clear-strikes`. */
export const adminGuildClearStrikesHandler = async (req: Request, res: Response<AdminGuildActionResponse>, next: NextFunction) => {
  try {
    await adminClearGuildStrikes({ player_id: param(req, 'player_id', PlayerError.NOT_FOUND) })
    return ok(res)
  } catch (err) {
    next(err)
  }
}

/** `POST /admin/guilds/job/:job_id/fail` and `/refund`. */
export const adminGuildJobHandler = (action: 'fail' | 'refund') => async (req: Request, res: Response<AdminGuildActionResponse>, next: NextFunction) => {
  try {
    await adminResolveGuildJob({
      job_id: param(req, 'job_id', GuildError.JOB_NOT_FOUND),
      action,
    })
    return ok(res)
  } catch (err) {
    next(err)
  }
}
