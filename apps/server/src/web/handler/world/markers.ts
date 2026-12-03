import {
  NextFunction, Request, Response
} from 'express'
import {
  WorldMarkersDataResponse,
  WorldMarkersResponse
} from '@eoneom/api-client/src/endpoints/world/markers'
import { WorldError } from '#core/world/error'
import { WorldMarkersQuery } from '#query/world/markers'
import { DescribedSettlements } from '#query/world/settlements'
import { getPlayerIdFromContext } from '#web/helpers'
import { parseIntegerParam } from '#web/handler/world/query-number'
import { Factory } from '#adapter/factory'
import { now } from '#shared/time'

export const worldMarkersHandler = async (
  req: Request,
  res: Response<WorldMarkersResponse>,
  next: NextFunction
) => {
  const min_x = parseIntegerParam(req.query.min_x)
  const max_x = parseIntegerParam(req.query.max_x)
  const min_y = parseIntegerParam(req.query.min_y)
  const max_y = parseIntegerParam(req.query.max_y)

  if (min_x === null || max_x === null || min_y === null || max_y === null) {
    return res.status(400).json({
      status: 'nok',
      error_code: WorldError.INVALID_BOUNDS
    })
  }

  try {
    const player_id = getPlayerIdFromContext(res)
    const result = await new WorldMarkersQuery().run({
      player_id,
      min_x,
      max_x,
      min_y,
      max_y
    })
    return res.json({
      status: 'ok',
      data: response_mapper(hideInMist(result, now()))
    })
  } catch (err) {
    next(err)
  }
}

/** Mist (slice 053): markers inside a mist region that are neither the viewer's nor an ally's lose name, owner and tag. */
const UNKNOWN = 'Inconnu'
const hideInMist = (result: DescribedSettlements, at: number): DescribedSettlements => {
  const world_events = Factory.getWorldEventService()
  const hidden = (relation: string, coordinates: { x: number, y: number }) => relation !== 'mine' && relation !== 'ally' && world_events.isMisted(coordinates, at)
  return {
    ...result,
    cities: result.cities.map(city => hidden(city.relation, city.coordinates)
      ? {
        ...city,
        name: UNKNOWN,
        owner_name: UNKNOWN,
        alliance_tag: null,
        occupation: city.occupation ? { ...city.occupation, occupier_name: UNKNOWN } : city.occupation,
      }
      : city),
    outposts: result.outposts.map(outpost => hidden(outpost.relation, outpost.coordinates)
      ? {
        ...outpost,
        owner_name: UNKNOWN,
        alliance_tag: null,
        occupation: outpost.occupation ? { ...outpost.occupation, occupier_name: UNKNOWN } : outpost.occupation,
      }
      : outpost),
  }
}

const response_mapper = ({
  viewer,
  cities,
  outposts
}: DescribedSettlements): WorldMarkersDataResponse => ({
  viewer,
  cities: cities.map(city => ({
    id: city.id,
    name: city.name,
    player_id: city.player_id,
    owner_name: city.owner_name,
    faction_code: city.faction_code,
    alliance_tag: city.alliance_tag,
    relation: city.relation,
    size: city.size,
    coordinates: city.coordinates,
    seen_at: city.seen_at,
    stale: city.stale,
    ...(city.occupation ? { occupation: city.occupation } : {}),
    ...(city.occupation_immune_until ? { occupation_immune_until: city.occupation_immune_until } : {}),
  })),
  outposts: outposts.map(outpost => ({
    id: outpost.id,
    player_id: outpost.player_id,
    owner_name: outpost.owner_name,
    faction_code: outpost.faction_code,
    alliance_tag: outpost.alliance_tag,
    relation: outpost.relation,
    type: outpost.type,
    coordinates: outpost.coordinates,
    seen_at: outpost.seen_at,
    stale: outpost.stale,
    ...(outpost.occupation ? { occupation: outpost.occupation } : {}),
    ...(outpost.occupation_immune_until ? { occupation_immune_until: outpost.occupation_immune_until } : {}),
  }))
})
