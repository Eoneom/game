import {
  NextFunction, Request, Response
} from 'express'
import type {
  RelicActivateResponse,
  RelicCopyResponse,
  RelicResponse,
} from '@eoneom/api-client/src/endpoints/relic/shared'
import { activateRelicPower } from '#app/command/relic/activate'
import {
  cancelRelicRebuild,
  startRelicRebuild,
} from '#app/command/relic/rebuild'
import {
  cancelRelicStudy,
  startRelicStudy,
} from '#app/command/relic/study'
import { transferRelic } from '#app/command/relic/transfer'
import {
  getRelicCopyView,
  getRelicOverview,
} from '#app/query/relic/overview'
import { RELIC_CODES } from '#core/journal/constant/arc'
import { RelicError } from '#core/relic/error'
import type { Coordinates } from '#core/world/value/coordinates'
import { isId } from '#shared/identification'
import { now } from '#shared/time'
import { getPlayerIdFromContext } from '#web/helpers'

const idParam = (req: Request, name: string, error: string): string => {
  const value = String(req.params[name] ?? '')
  if (!isId(value)) {
    throw new Error(error)
  }
  return value
}

const copyIdFrom = (req: Request) => idParam(req, 'copy_id', RelicError.NOT_FOUND)

/** `GET /relic` (slice 050): copies, catalogue, limits, cities and rules. */
export const relicOverviewHandler = async (
  _req: Request,
  res: Response<RelicResponse>,
  next: NextFunction
) => {
  try {
    return res.json({
      status: 'ok',
      data: await getRelicOverview({
        player_id: getPlayerIdFromContext(res),
        at: now(),
      }),
    })
  } catch (err) {
    next(err)
  }
}

/** `POST /relic/rebuild { city_id, relic_code }`. */
export const relicRebuildHandler = async (
  req: Request,
  res: Response<RelicCopyResponse>,
  next: NextFunction
) => {
  try {
    const player_id = getPlayerIdFromContext(res)
    const {
      city_id, relic_code
    } = req.body ?? {}
    if (typeof city_id !== 'string' || !isId(city_id)) {
      throw new Error(RelicError.NOT_FOUND)
    }
    if (!(RELIC_CODES as readonly string[]).includes(relic_code)) {
      throw new Error(RelicError.UNKNOWN_RELIC)
    }
    const at = now()
    const copy = await startRelicRebuild({
      player_id,
      city_id,
      relic_code,
      at,
    })
    return res.json({
      status: 'ok',
      data: await getRelicCopyView({
        player_id,
        copy_id: copy.id,
        at,
      }),
    })
  } catch (err) {
    next(err)
  }
}

/** `DELETE /relic/rebuild/:city_id`: full refund. */
export const relicCancelRebuildHandler = async (
  req: Request,
  res: Response<RelicCopyResponse>,
  next: NextFunction
) => {
  try {
    await cancelRelicRebuild({
      player_id: getPlayerIdFromContext(res),
      city_id: idParam(req, 'city_id', RelicError.NO_REBUILD),
    })
    return res.json({
      status: 'ok',
      data: null,
    })
  } catch (err) {
    next(err)
  }
}

/** `POST /relic/:copy_id/activate { power_id, target? }`. */
export const relicActivateHandler = async (
  req: Request,
  res: Response<RelicActivateResponse>,
  next: NextFunction
) => {
  try {
    const player_id = getPlayerIdFromContext(res)
    const copy_id = copyIdFrom(req)
    const {
      power_id, target
    } = req.body ?? {}
    if (typeof power_id !== 'string') {
      throw new Error(RelicError.POWER_NOT_ACTIVE)
    }
    const at = now()
    const result = await activateRelicPower({
      player_id,
      copy_id,
      power_id,
      target: target && typeof target === 'object' ? {
        x: Number(target.x),
        y: Number(target.y),
      } as Coordinates : undefined,
      at,
    })
    const copy = await getRelicCopyView({
      player_id,
      copy_id,
      at,
    })
    if (!copy) {
      throw new Error(RelicError.NOT_FOUND)
    }
    return res.json({
      status: 'ok',
      data: {
        copy,
        outcome: {
          power_id: result.power_id,
          revealed: result.revealed,
          ends_at: result.ends_at,
          revealed_cells: result.summary.revealed_cells,
          revealed_area: result.summary.revealed_center
            ? {
              center: result.summary.revealed_center,
              radius: result.summary.revealed_radius,
            }
            : null,
          sites_spawned: result.summary.sites_spawned,
          copies_awakened: result.summary.copies_awakened,
          resources: result.summary.resources,
          troops_lost: result.summary.troops_lost,
        },
      },
    })
  } catch (err) {
    next(err)
  }
}

/** `POST /relic/:copy_id/study { kind }`. */
export const relicStudyHandler = async (
  req: Request,
  res: Response<RelicCopyResponse>,
  next: NextFunction
) => {
  try {
    const player_id = getPlayerIdFromContext(res)
    const copy_id = copyIdFrom(req)
    const kind = req.body?.kind === 'awaken' ? 'awaken' : 'study'
    const at = now()
    await startRelicStudy({
      player_id,
      copy_id,
      kind,
      at,
    })
    return res.json({
      status: 'ok',
      data: await getRelicCopyView({
        player_id,
        copy_id,
        at,
      }),
    })
  } catch (err) {
    next(err)
  }
}

/** `DELETE /relic/:copy_id/study`: refunds the cost. */
export const relicCancelStudyHandler = async (
  req: Request,
  res: Response<RelicCopyResponse>,
  next: NextFunction
) => {
  try {
    const player_id = getPlayerIdFromContext(res)
    const copy_id = copyIdFrom(req)
    await cancelRelicStudy({
      player_id,
      copy_id,
    })
    return res.json({
      status: 'ok',
      data: await getRelicCopyView({
        player_id,
        copy_id,
        at: now(),
      }),
    })
  } catch (err) {
    next(err)
  }
}

/** `POST /relic/:copy_id/transfer { city_id }`. */
export const relicTransferHandler = async (
  req: Request,
  res: Response<RelicCopyResponse>,
  next: NextFunction
) => {
  try {
    const player_id = getPlayerIdFromContext(res)
    const copy_id = copyIdFrom(req)
    const city_id = req.body?.city_id
    if (typeof city_id !== 'string' || !isId(city_id)) {
      throw new Error(RelicError.INVALID_TRANSFER_TARGET)
    }
    const at = now()
    await transferRelic({
      player_id,
      copy_id,
      city_id,
      at,
    })
    return res.json({
      status: 'ok',
      data: await getRelicCopyView({
        player_id,
        copy_id,
        at,
      }),
    })
  } catch (err) {
    next(err)
  }
}
