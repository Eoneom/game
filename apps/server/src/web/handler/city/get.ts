import { resolveDefaultCombatStrategy } from '#core/combat/value/combat-strategy'
import { RequestError } from '@eoneom/api-client'
import {
  NextFunction,
  Request,
  Response
} from 'express'
import {
  CityGetRequest,
  CityGetResponse,
  CityGetDataResponse
} from '@eoneom/api-client/src/endpoints/city/get'
import { getPlayerIdFromContext } from '#web/helpers'
import { Factory } from '#adapter/factory'
import {
  CityGetQuery,
  CityGetQueryResponse
} from '#query/city/get'

export const cityGetHandler = async (
  req: Request<CityGetRequest>,
  res: Response<CityGetResponse>,
  next: NextFunction
) => {
  const city_id = req.params.city_id
  if (!city_id) {
    return res.status(400).json({
      status: 'nok',
      error_code: RequestError.CITY_ID_NOT_FOUND
    })
  }

  try {
    const player_id = getPlayerIdFromContext(res)
    const result = await new CityGetQuery().run({
      player_id,
      city_id
    })

    // Slice 070: the militia, the occupation and the répit.
    const occupation = await Factory.getOccupationPort().placeView({
      place: {
        kind: 'city',
        id: city_id,
      },
      viewer_id: player_id,
      at: Date.now(),
    })
    const response = {
      ...response_mapper(result),
      ...occupation,
    }

    return res.json({
      status: 'ok',
      data: response
    })
  } catch (err) {
    next(err)
  }
}

const response_mapper = ({
  city,
  maximum_building_levels,
  building_levels_used,
  earnings_per_second,
  pre_cell_earnings_per_second,
  cell_resource_coefficient,
  technology_production_multiplier,
  faction_production_multiplier,
  relic_production_lines,
  world_event,
  cell,
  resource_stock,
  warehouses_capacity,
  warehouse_space_remaining,
  warehouse_full_in_seconds,
  energy,
  pre_cell_energy,
  neutral_photovoltaic_energy,
  cell_solar_coefficient,
  photovoltaic_optimization_level,
  energy_consumption,
  production_energy_ratio }: CityGetQueryResponse): CityGetDataResponse => {
  return {
    id: city.id,
    name: city.name,
    default_combat_strategy: resolveDefaultCombatStrategy(city.default_combat_strategy),
    plastic: resource_stock.plastic,
    mushroom: resource_stock.mushroom,
    plasma: resource_stock.plasma,
    water: resource_stock.water,
    energy,
    pre_cell_energy,
    neutral_photovoltaic_energy,
    cell_solar_coefficient,
    photovoltaic_optimization_level,
    energy_consumption,
    production_energy_ratio,
    maximum_building_levels,
    building_levels_used,
    earnings_per_second: {
      plastic: earnings_per_second.plastic,
      mushroom: earnings_per_second.mushroom,
      plasma: earnings_per_second.plasma,
      water: earnings_per_second.water
    },
    pre_cell_earnings_per_second: {
      plastic: pre_cell_earnings_per_second.plastic,
      mushroom: pre_cell_earnings_per_second.mushroom,
      plasma: pre_cell_earnings_per_second.plasma,
      water: pre_cell_earnings_per_second.water
    },
    cell_resource_coefficient: {
      plastic: cell_resource_coefficient.plastic,
      mushroom: cell_resource_coefficient.mushroom,
      // Water purifier coefficient (slice 055), effective with terraforming (slice 060).
      water: cell_resource_coefficient.water,
    },
    technology_production_multiplier: {
      plastic: technology_production_multiplier.plastic,
      mushroom: technology_production_multiplier.mushroom,
      plasma: technology_production_multiplier.plasma,
      water: technology_production_multiplier.water
    },
    faction_production_multiplier: {
      plastic: faction_production_multiplier.plastic,
      mushroom: faction_production_multiplier.mushroom
    },
    ...(relic_production_lines && relic_production_lines.length > 0
      ? {
        relic_production_lines: relic_production_lines.map(line => ({
          relic_code: line.relic_code,
          power_id: line.power_id,
          name: line.revealed ? Factory.getRelicContent().by_code.get(line.relic_code)?.name ?? line.relic_code : null,
          resource: line.resource,
          multiplier: line.multiplier,
        })),
      }
      : {}),
    world_event: world_event ?? null,
    warehouses_capacity: {
      plastic: warehouses_capacity.plastic,
      mushroom: warehouses_capacity.mushroom
    },
    warehouse_space_remaining: {
      plastic: warehouse_space_remaining.plastic,
      mushroom: warehouse_space_remaining.mushroom
    },
    warehouse_full_in_seconds: {
      plastic: warehouse_full_in_seconds.plastic,
      mushroom: warehouse_full_in_seconds.mushroom
    },
    coordinates: {
      x: cell.coordinates.x,
      y: cell.coordinates.y
    }
  }
}
