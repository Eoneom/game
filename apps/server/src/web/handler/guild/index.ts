import {
  NextFunction, Request, Response
} from 'express'
import type {
  GuildActionResponse,
  GuildBoardResponse,
  GuildJobResponse,
  GuildOverviewResponse,
} from '@eoneom/api-client/src/endpoints/guild/shared'
import {
  abandonGuildJob,
  cancelGuildJob,
  deliverGuildJob,
  postGuildJob,
  takeGuildJob,
} from '#app/command/guild/board'
import {
  convertInHouse,
  layGuildRoad,
  raiseOwnBuilding,
  revealWithMapper,
} from '#app/command/guild/exclusive'
import {
  buyGuildBoost,
  joinGuild,
  leaveGuild,
} from '#app/command/guild/membership'
import { getGuildBoard } from '#app/query/guild/board'
import { getGuildOverview } from '#app/query/guild/overview'
import type { BuildingCode } from '#core/building/constant/code'
import { GuildError } from '#core/guild/error'
import type {
  ConvertibleResource,
  GuildJob,
} from '#core/guild/type'
import { isId } from '#shared/identification'
import { getPlayerIdFromContext } from '#web/helpers'

type Handler<T> = (req: Request, res: Response<T>, next: NextFunction) => Promise<unknown>

const cityIdFrom = (value: unknown): string => {
  if (typeof value !== 'string' || !isId(value)) {
    throw new Error(GuildError.INVALID_PARAMS)
  }
  return value
}

const jobIdFrom = (req: Request): string => {
  const value = String(req.params.job_id ?? '')
  if (!isId(value)) {
    throw new Error(GuildError.JOB_NOT_FOUND)
  }
  return value
}

const overview = async (res: Response) => getGuildOverview({ player_id: getPlayerIdFromContext(res) })

const jobResponse = (job: GuildJob) => ({
  status: 'ok' as const,
  data: {
    job_id: job.id,
    status: job.status,
  },
})

const handle = <T>(fn: (req: Request, res: Response<T>) => Promise<T>): Handler<T> => async (req, res, next) => {
  try {
    return res.json(await fn(req, res))
  } catch (err) {
    next(err)
  }
}

/** `GET /guild` (slice 056 §6). */
export const guildOverviewHandler = handle<GuildOverviewResponse>(async (_req, res) => ({
  status: 'ok',
  data: await overview(res),
}))

/** `POST /guild/join { guild_code }`. */
export const guildJoinHandler = handle<GuildOverviewResponse>(async (req, res) => {
  await joinGuild({
    player_id: getPlayerIdFromContext(res),
    guild_code: String(req.body?.guild_code ?? ''),
  })
  return {
    status: 'ok',
    data: await overview(res),
  }
})

/** `POST /guild/leave`. */
export const guildLeaveHandler = handle<GuildOverviewResponse>(async (_req, res) => {
  await leaveGuild({ player_id: getPlayerIdFromContext(res) })
  return {
    status: 'ok',
    data: await overview(res),
  }
})

/** `POST /guild/boost { steps, city_id }`. */
export const guildBoostHandler = handle<GuildOverviewResponse>(async (req, res) => {
  await buyGuildBoost({
    player_id: getPlayerIdFromContext(res),
    steps: Number(req.body?.steps),
    city_id: cityIdFrom(req.body?.city_id),
  })
  return {
    status: 'ok',
    data: await overview(res),
  }
})

/** `GET /guild/board/:guild_code`. */
export const guildBoardHandler = handle<GuildBoardResponse>(async (req, res) => ({
  status: 'ok',
  data: await getGuildBoard({
    player_id: getPlayerIdFromContext(res),
    guild_code: String(req.params.guild_code ?? ''),
  }),
}))

/** `POST /guild/board/:guild_code/job { service_code, params, reward, city_id }`. */
export const guildPostJobHandler = handle<GuildJobResponse>(async (req, res) => jobResponse(await postGuildJob({
  player_id: getPlayerIdFromContext(res),
  guild_code: String(req.params.guild_code ?? ''),
  service_code: String(req.body?.service_code ?? ''),
  params: typeof req.body?.params === 'object' && req.body.params !== null ? req.body.params : {},
  reward: Number(req.body?.reward),
  city_id: cityIdFrom(req.body?.city_id),
})))

/** `POST /guild/job/:job_id/take { city_id? }`. */
export const guildTakeJobHandler = handle<GuildJobResponse>(async (req, res) => jobResponse(await takeGuildJob({
  player_id: getPlayerIdFromContext(res),
  job_id: jobIdFrom(req),
  city_id: req.body?.city_id ? cityIdFrom(req.body.city_id) : undefined,
})))

/** `POST /guild/job/:job_id/abandon`. */
export const guildAbandonJobHandler = handle<GuildJobResponse>(async (req, res) => jobResponse(await abandonGuildJob({
  player_id: getPlayerIdFromContext(res),
  job_id: jobIdFrom(req),
})))

/** `POST /guild/job/:job_id/cancel`. */
export const guildCancelJobHandler = handle<GuildJobResponse>(async (req, res) => jobResponse(await cancelGuildJob({
  player_id: getPlayerIdFromContext(res),
  job_id: jobIdFrom(req),
})))

/** `POST /guild/job/:job_id/deliver` (direct services). */
export const guildDeliverJobHandler = handle<GuildJobResponse>(async (req, res) => jobResponse(await deliverGuildJob({
  player_id: getPlayerIdFromContext(res),
  job_id: jobIdFrom(req),
})))

/** `POST /guild/house/convert { city_id, from, to, amount }` (Maison de négoce). */
export const guildConvertHandler = handle<GuildActionResponse>(async (req, res) => {
  const { received } = await convertInHouse({
    player_id: getPlayerIdFromContext(res),
    city_id: cityIdFrom(req.body?.city_id),
    from: req.body?.from as ConvertibleResource,
    to: req.body?.to as ConvertibleResource,
    amount: Number(req.body?.amount),
  })
  return {
    status: 'ok',
    data: {
      ok: true,
      received,
    },
  }
})

/** `POST /guild/raise { city_id, building_code }` (Atelier d'architecture, own building). */
export const guildRaiseHandler = handle<GuildActionResponse>(async (req, res) => {
  await raiseOwnBuilding({
    player_id: getPlayerIdFromContext(res),
    city_id: cityIdFrom(req.body?.city_id),
    building_code: String(req.body?.building_code ?? '') as BuildingCode,
  })
  return {
    status: 'ok',
    data: { ok: true },
  }
})

/** `POST /guild/road { city_id, destination }` (« Tracer une route »). */
export const guildRoadHandler = handle<GuildActionResponse>(async (req, res) => {
  const destination = req.body?.destination ?? {}
  const x = Number(destination.x)
  const y = Number(destination.y)
  if (!Number.isInteger(x) || !Number.isInteger(y)) {
    throw new Error(GuildError.INVALID_ROAD)
  }
  await layGuildRoad({
    player_id: getPlayerIdFromContext(res),
    city_id: cityIdFrom(req.body?.city_id),
    destination: {
      x,
      y,
    },
  })
  return {
    status: 'ok',
    data: { ok: true },
  }
})

/** `POST /guild/mapper { city_id }` (Cartothèque). */
export const guildMapperHandler = handle<GuildActionResponse>(async (req, res) => {
  const { revealed } = await revealWithMapper({
    player_id: getPlayerIdFromContext(res),
    city_id: cityIdFrom(req.body?.city_id),
  })
  return {
    status: 'ok',
    data: {
      ok: true,
      revealed,
    },
  }
})
