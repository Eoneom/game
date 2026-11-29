import {
  NextFunction, Request, Response
} from 'express'
import type {
  TerraformCancelResponse,
  TerraformCityResponse,
  TerraformOrderResponse,
  TerraformOutpostResponse,
} from '@eoneom/api-client/src/endpoints/terraform/shared'
import {
  cancelTerraformProject,
  startTerraformProject,
} from '#app/command/terraform/project'
import {
  cancelOutpostTerraform,
  orderOutpostTerraform,
  resumeOutpostTerraform,
} from '#app/command/terraform/work'
import { getCityTerraform } from '#app/query/terraform/city'
import { getOutpostTerraform } from '#app/query/terraform/outpost'
import { CityError } from '#core/city/error'
import { OutpostError } from '#core/outpost/error'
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

const cityIdFrom = (value: unknown): string => {
  const city_id = String(value ?? '')
  if (!isId(city_id)) {
    throw new Error(CityError.NOT_FOUND)
  }
  return city_id
}

const outpostIdFrom = (req: Request): string => {
  const outpost_id = String(req.params.outpost_id ?? '')
  if (!isId(outpost_id)) {
    throw new Error(OutpostError.NOT_FOUND)
  }
  return outpost_id
}

const body = (req: Request): Record<string, unknown> => (req.body ?? {}) as Record<string, unknown>

/** `GET /city/:city_id/terraform` (slice 060 §5). */
export const terraformCityGetHandler = handle<TerraformCityResponse>(async (req, res) => ({
  status: 'ok',
  data: await getCityTerraform({
    player_id: getPlayerIdFromContext(res),
    city_id: cityIdFrom(req.params.city_id),
  }),
}))

/** `POST /city/:city_id/terraform` `{ track, tier }`: answers the city view with the running project. */
export const terraformCityStartHandler = handle<TerraformCityResponse>(async (req, res) => {
  const player_id = getPlayerIdFromContext(res)
  const city_id = cityIdFrom(req.params.city_id)
  await startTerraformProject({
    player_id,
    city_id,
    track: body(req).track,
    tier: body(req).tier,
  })
  return {
    status: 'ok',
    data: await getCityTerraform({
      player_id,
      city_id,
    }),
  }
})

/** `DELETE /city/:city_id/terraform`: 80 % of the cost back. */
export const terraformCityCancelHandler = handle<TerraformCancelResponse>(async (req, res) => ({
  status: 'ok',
  data: await cancelTerraformProject({
    player_id: getPlayerIdFromContext(res),
    city_id: cityIdFrom(req.params.city_id),
  }),
}))

/** `GET /outpost/:outpost_id/terraform`. */
export const terraformOutpostGetHandler = handle<TerraformOutpostResponse>(async (req, res) => ({
  status: 'ok',
  data: await getOutpostTerraform({
    player_id: getPlayerIdFromContext(res),
    outpost_id: outpostIdFrom(req),
  }),
}))

/** `POST /outpost/:outpost_id/terraform` `{ type, tier, city_id, engineer? }`: sends the convoy. */
export const terraformOutpostOrderHandler = handle<TerraformOrderResponse>(async (req, res) => {
  const player_id = getPlayerIdFromContext(res)
  const outpost_id = outpostIdFrom(req)
  const { movement_id } = await orderOutpostTerraform({
    player_id,
    outpost_id,
    type: body(req).type,
    tier: body(req).tier,
    city_id: cityIdFrom(body(req).city_id),
    engineer: body(req).engineer === true,
  })
  return {
    status: 'ok',
    data: {
      ...await getOutpostTerraform({
        player_id,
        outpost_id,
      }),
      movement_id,
    },
  }
})

/** `DELETE /outpost/:outpost_id/terraform`: stops the work on site (materials lost). */
export const terraformOutpostCancelHandler = handle<TerraformCancelResponse>(async (req, res) => {
  await cancelOutpostTerraform({
    player_id: getPlayerIdFromContext(res),
    outpost_id: outpostIdFrom(req),
  })
  return {
    status: 'ok',
    data: { refund: null },
  }
})

/** `POST /outpost/:outpost_id/terraform/resume`: a work paused by a battle goes on. */
export const terraformOutpostResumeHandler = handle<TerraformOutpostResponse>(async (req, res) => {
  const player_id = getPlayerIdFromContext(res)
  const outpost_id = outpostIdFrom(req)
  await resumeOutpostTerraform({
    player_id,
    outpost_id,
  })
  return {
    status: 'ok',
    data: await getOutpostTerraform({
      player_id,
      outpost_id,
    }),
  }
})
