import {
  NextFunction, Request, Response
} from 'express'
import type {
  OccupationHaulResponse,
  OccupationListResponse,
  OccupationResponse,
  OccupationRevoltResponse,
  OccupationWithdrawResponse,
} from '@eoneom/api-client/src/endpoints/occupation/shared'
import {
  haulTribute,
  launchRevolt,
  setOccupationPolicy,
  setOccupationStrategy,
  withdrawOccupation,
} from '#app/command/occupation/actions'
import { listOccupationViews } from '#app/query/occupation/list'
import { getOccupationView } from '#app/query/occupation/view'
import type { CombatStrategy } from '#core/combat/value/combat-strategy'
import type { OccupationPolicy } from '#core/occupation/constant'
import { OccupationError } from '#core/occupation/error'
import type { TroopCount } from '#core/troop/type'
import type { Coordinates } from '#core/world/value/coordinates'
import { isId } from '#shared/identification'
import { now } from '#shared/time'
import { getPlayerIdFromContext } from '#web/helpers'

type Handler<T> = (req: Request, res: Response<T>, next: NextFunction) => Promise<unknown>

const handle = <T>(fn: (req: Request, res: Response<T>) => Promise<T>): Handler<T> => async (req, res, next) => {
  try {
    return res.json(await fn(req, res))
  } catch (err) {
    next(err)
  }
}

const occupationIdFrom = (req: Request): string => {
  const value = String(req.params.occupation_id ?? '')
  if (!isId(value)) {
    throw new Error(OccupationError.NOT_FOUND)
  }
  return value
}

const bodyOf = (req: Request): Record<string, unknown> => (req.body ?? {}) as Record<string, unknown>

const coordinatesFrom = (value: unknown): Coordinates | null => {
  if (!value || typeof value !== 'object') {
    return null
  }
  const { x, y } = value as Record<string, unknown>
  if (!Number.isInteger(x) || !Number.isInteger(y)) {
    return null
  }
  return {
    x: x as number,
    y: y as number,
  }
}

const troopsFrom = (value: unknown): TroopCount[] => {
  if (!Array.isArray(value)) {
    throw new Error(OccupationError.INVALID_HAUL)
  }
  return value.map(entry => {
    const { code, count } = (entry ?? {}) as Record<string, unknown>
    if (typeof code !== 'string' || !Number.isInteger(count) || (count as number) < 0) {
      throw new Error(OccupationError.INVALID_HAUL)
    }
    return {
      code: code as TroopCount['code'],
      count: count as number,
    }
  })
}

const detail = async (player_id: string, occupation_id: string): Promise<OccupationResponse> => ({
  status: 'ok',
  data: {
    occupation: await getOccupationView({
      player_id,
      occupation_id,
      at: now(),
    }),
  },
})

/** `GET /occupation` (slice 070 §10). */
export const occupationListHandler = handle<OccupationListResponse>(async (_req, res) => ({
  status: 'ok',
  data: {
    occupations: await listOccupationViews({
      player_id: getPlayerIdFromContext(res),
      at: now(),
    }),
  },
}))

/** `GET /occupation/:occupation_id`. */
export const occupationGetHandler = handle<OccupationResponse>(async (req, res) =>
  detail(getPlayerIdFromContext(res), occupationIdFrom(req)))

/** `POST /occupation/:occupation_id/policy` `{ policy }` (occupier). */
export const occupationPolicyHandler = handle<OccupationResponse>(async (req, res) => {
  const player_id = getPlayerIdFromContext(res)
  const occupation_id = occupationIdFrom(req)
  await setOccupationPolicy({
    player_id,
    occupation_id,
    policy: bodyOf(req).policy as OccupationPolicy,
  })
  return detail(player_id, occupation_id)
})

/** `POST /occupation/:occupation_id/strategy` `{ combat_strategy }` (occupier). */
export const occupationStrategyHandler = handle<OccupationResponse>(async (req, res) => {
  const player_id = getPlayerIdFromContext(res)
  const occupation_id = occupationIdFrom(req)
  await setOccupationStrategy({
    player_id,
    occupation_id,
    combat_strategy: bodyOf(req).combat_strategy as CombatStrategy,
  })
  return detail(player_id, occupation_id)
})

/** `POST /occupation/:occupation_id/haul` `{ troops, destination }` (occupier). */
export const occupationHaulHandler = handle<OccupationHaulResponse>(async (req, res) => {
  const body = bodyOf(req)
  const destination = coordinatesFrom(body.destination)
  if (!destination) {
    throw new Error(OccupationError.INVALID_HAUL)
  }
  const result = await haulTribute({
    player_id: getPlayerIdFromContext(res),
    occupation_id: occupationIdFrom(req),
    troops: troopsFrom(body.troops),
    destination,
  })
  return {
    status: 'ok',
    data: result,
  }
})

/** `POST /occupation/:occupation_id/withdraw` `{ destination? }` (occupier). */
export const occupationWithdrawHandler = handle<OccupationWithdrawResponse>(async (req, res) => {
  await withdrawOccupation({
    player_id: getPlayerIdFromContext(res),
    occupation_id: occupationIdFrom(req),
    destination: coordinatesFrom(bodyOf(req).destination),
  })
  return {
    status: 'ok',
    data: { withdrawn: true },
  }
})

/** `POST /occupation/:occupation_id/revolt` `{ combat_strategy }` (owner). */
export const occupationRevoltHandler = handle<OccupationRevoltResponse>(async (req, res) => {
  const result = await launchRevolt({
    player_id: getPlayerIdFromContext(res),
    occupation_id: occupationIdFrom(req),
    combat_strategy: bodyOf(req).combat_strategy as CombatStrategy,
  })
  return {
    status: 'ok',
    data: result,
  }
})
