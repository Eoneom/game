import {
  NextFunction, Request, Response
} from 'express'
import type {
  RouteDeleteResponse,
  RouteItem,
  RouteListResponse,
  RouteRefusalsResponse,
  RouteResponse,
} from '@eoneom/api-client/src/endpoints/route/shared'
import { setRouteRefusals } from '#app/command/alliance/route-refusals'
import { createResourceRoute } from '#app/command/route/create'
import type { RouteDefinitionInput } from '#app/command/route/shared'
import {
  deleteResourceRoute,
  pauseResourceRoute,
  resumeResourceRoute,
} from '#app/command/route/state'
import { updateResourceRoute } from '#app/command/route/update'
import { listResourceRoutes } from '#app/query/route/list'
import { RouteError } from '#core/route/error'
import { isId } from '#shared/identification'
import { getPlayerIdFromContext } from '#web/helpers'

type Handler<T> = (req: Request, res: Response<T>, next: NextFunction) => Promise<unknown>

const handle = <T>(fn: (req: Request, res: Response<T>) => Promise<T>): Handler<T> => async (req, res, next) => {
  try {
    return res.json(await fn(req, res))
  } catch (err) {
    next(err)
  }
}

const routeIdFrom = (req: Request): string => {
  const value = String(req.params.route_id ?? '')
  if (!isId(value)) {
    throw new Error(RouteError.NOT_FOUND)
  }
  return value
}

const definitionFrom = (req: Request): RouteDefinitionInput => {
  const body = (req.body ?? {}) as Record<string, unknown>
  return {
    name: body.name,
    origin: body.origin,
    destination: body.destination,
    carriers: body.carriers,
    cargo: body.cargo,
    rule: body.rule,
  }
}

/** The route as `GET /route` lists it, after a change. */
const routeView = async (player_id: string, route_id: string): Promise<RouteItem> => {
  const routes = await listResourceRoutes({ player_id })
  const route = routes.find(candidate => candidate.id === route_id)
  if (!route) {
    throw new Error(RouteError.NOT_FOUND)
  }
  return route
}

/** `GET /route` (slice 061 §6). */
export const routeListHandler = handle<RouteListResponse>(async (_req, res) => ({
  status: 'ok',
  data: { routes: await listResourceRoutes({ player_id: getPlayerIdFromContext(res) }) },
}))

/** `POST /route`. */
export const routeCreateHandler = handle<RouteResponse>(async (req, res) => {
  const player_id = getPlayerIdFromContext(res)
  const route = await createResourceRoute({
    player_id,
    input: definitionFrom(req),
  })
  return {
    status: 'ok',
    data: { route: await routeView(player_id, route.id) },
  }
})

/** `PUT /route/:route_id`. */
export const routeUpdateHandler = handle<RouteResponse>(async (req, res) => {
  const player_id = getPlayerIdFromContext(res)
  const route = await updateResourceRoute({
    player_id,
    route_id: routeIdFrom(req),
    input: definitionFrom(req),
  })
  return {
    status: 'ok',
    data: { route: await routeView(player_id, route.id) },
  }
})

/** `POST /route/:route_id/pause`. */
export const routePauseHandler = handle<RouteResponse>(async (req, res) => {
  const player_id = getPlayerIdFromContext(res)
  const route = await pauseResourceRoute({
    player_id,
    route_id: routeIdFrom(req),
  })
  return {
    status: 'ok',
    data: { route: await routeView(player_id, route.id) },
  }
})

/** `POST /route/:route_id/resume`. */
export const routeResumeHandler = handle<RouteResponse>(async (req, res) => {
  const player_id = getPlayerIdFromContext(res)
  const route = await resumeResourceRoute({
    player_id,
    route_id: routeIdFrom(req),
  })
  return {
    status: 'ok',
    data: { route: await routeView(player_id, route.id) },
  }
})

/** `DELETE /route/:route_id`. */
export const routeDeleteHandler = handle<RouteDeleteResponse>(async (req, res) => {
  const route_id = routeIdFrom(req)
  await deleteResourceRoute({
    player_id: getPlayerIdFromContext(res),
    route_id,
  })
  return {
    status: 'ok',
    data: { route_id },
  }
})

/** `PUT /alliance/route-refusals { refused_player_ids }`. */
export const allianceRouteRefusalsHandler = handle<RouteRefusalsResponse>(async (req, res) => ({
  status: 'ok',
  data: {
    refused_player_ids: await setRouteRefusals({
      player_id: getPlayerIdFromContext(res),
      refused_player_ids: (req.body ?? {}).refused_player_ids,
    }),
  },
}))
