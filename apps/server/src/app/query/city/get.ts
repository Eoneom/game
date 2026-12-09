import { Factory } from '#app/factory'
import { GenericQuery } from '#query/generic'
import { AppService } from '#app/service'
import { ProductionService } from '#app/service/production'
import { Resource, WarehouseCapacity } from '#shared/resource'
import { now } from '#shared/time'
import { CellEntity } from '#core/world/cell/entity'
import { CityEntity } from '#core/city/entity'
import { CityError } from '#core/city/error'
import { ResourcesService } from '#core/resources/service'
import { ResourceStockEntity } from '#core/resources/resource-stock/entity'
import type { PlaceOccupationView } from '#core/occupation/view'
import type { ProductionWorldEventLine } from '#core/production/multipliers'
import type { RelicProductionLine } from '#core/relic/modifiers'
import {
  cityUpkeepShare,
  type CityUpkeepShare,
} from '#app/service/upkeep'

interface CityGetQueryRequest {
  city_id: string
  player_id: string
}

export interface CityGetQueryResponse {
  city: CityEntity
  earnings_per_second: Resource
  pre_cell_earnings_per_second: Resource
  cell_resource_coefficient: Resource
  technology_production_multiplier: Resource
  faction_production_multiplier: Resource
  /** « Relique » lines (slice 050); absent or empty without relic effects on this city. */
  relic_production_lines?: RelicProductionLine[]
  /** World event over the city (slice 053). */
  world_events?: ProductionWorldEventLine[]
  maximum_building_levels: number
  building_levels_used: number
  cell: CellEntity
  resource_stock: ResourceStockEntity
  warehouses_capacity: WarehouseCapacity
  warehouse_space_remaining: WarehouseCapacity
  warehouse_full_in_seconds: WarehouseCapacity
  energy: number
  pre_cell_energy: number
  neutral_photovoltaic_energy: number
  cell_solar_coefficient: number
  photovoltaic_optimization_level: number
  energy_consumption: number
  production_energy_ratio: number
}

export class CityGetQuery extends GenericQuery<CityGetQueryRequest, CityGetQueryResponse> {
  constructor() {
    super({ name: 'city:get' })
  }

  protected async get({
    city_id,
    player_id
  }: CityGetQueryRequest): Promise<CityGetQueryResponse> {
    const city = await this.repository.city.get(city_id)
    if (!city.isOwnedBy(player_id)) {
      throw new Error(CityError.NOT_OWNER)
    }

    const [
      {
        cell,
        breakdown: production,
        energy_consumption: energy_consumption_breakdown,
        energy: energy_breakdown,
        warehouses_capacity,
      },
      maximum_building_levels,
      total_building_levels,
      raised_codes,
    ] = await Promise.all([
      ProductionService.getCityProduction({
        city_id: city.id,
        player_id
      }),
      AppService.getCityMaximumBuildingLevels({ city_id: city.id }),
      this.repository.building.getTotalLevels({ city_id: city.id }),
      // Slice 056: « Surélévation » levels sit outside the city's level cap, as in `startBuildingUpgrade`.
      Factory.getGuildPort().raisedCodes({ city_id: city.id }),
    ])
    const building_levels_used = total_building_levels - raised_codes.length

    const stock_row = await this.repository.resource_stock.getByCellId({ cell_id: cell.id })

    AppService.assertResourceStockMatchesCityCell({
      city,
      city_cell: cell,
      stock: stock_row
    })

    const { stock: stock_as_of_now } = stock_row.gather({
      gather_at_time: now(),
      earnings_per_second: production.earnings_per_second,
      warehouses_capacity
    })

    const warehouse_space_remaining: WarehouseCapacity = {
      plastic: Math.max(0, warehouses_capacity.plastic - stock_as_of_now.plastic),
      mushroom: Math.max(0, warehouses_capacity.mushroom - stock_as_of_now.mushroom)
    }

    const warehouse_full_in_seconds: WarehouseCapacity = {
      plastic: ResourcesService.computeWarehouseFullInSeconds({
        space_remaining: warehouses_capacity.plastic - stock_as_of_now.plastic,
        earnings_per_second: production.earnings_per_second.plastic
      }),
      mushroom: ResourcesService.computeWarehouseFullInSeconds({
        space_remaining: warehouses_capacity.mushroom - stock_as_of_now.mushroom,
        earnings_per_second: production.earnings_per_second.mushroom
      })
    }

    return {
      city,
      earnings_per_second: production.earnings_per_second,
      pre_cell_earnings_per_second: production.pre_cell_earnings_per_second,
      cell_resource_coefficient: production.cell_resource_coefficient,
      technology_production_multiplier: production.technology_production_multiplier,
      faction_production_multiplier: production.faction_production_multiplier,
      relic_production_lines: production.relic_production_lines,
      world_events: production.world_events,
      maximum_building_levels,
      building_levels_used,
      cell,
      resource_stock: stock_as_of_now,
      warehouses_capacity,
      warehouse_space_remaining,
      warehouse_full_in_seconds,
      energy: energy_breakdown.energy,
      pre_cell_energy: energy_breakdown.pre_cell_energy,
      neutral_photovoltaic_energy: energy_breakdown.neutral_photovoltaic_energy,
      cell_solar_coefficient: energy_breakdown.cell_solar_coefficient,
      photovoltaic_optimization_level: energy_breakdown.photovoltaic_optimization_level,
      energy_consumption: energy_consumption_breakdown.energy_consumption,
      production_energy_ratio: energy_consumption_breakdown.production_energy_ratio,
    }
  }
}

/** A « Relique » line with the relic's name, `null` while the holder has not revealed the power. */
export type CityRelicProductionLine = RelicProductionLine & { name: string | null }

export type CityViewResponse = Omit<CityGetQueryResponse, 'relic_production_lines'> & {
  relic_production_lines?: CityRelicProductionLine[]
  /** Slice 070: the militia, the occupation and the répit, as the viewer sees them. */
  place_occupation: PlaceOccupationView
  /** Slice 077: the city's Upkeep share; `earnings_per_second` stays gross. */
  upkeep: CityUpkeepShare
}

/**
 * The city screen read (`GET /city/:city_id`): `CityGetQuery`, the relic names of its « Relique » lines and the
 * occupation view (slice 073: the handler no longer reads the occupation port or the relic content). The AI keeps
 * calling `CityGetQuery` alone.
 */
export async function getCityView({
  city_id,
  player_id,
}: CityGetQueryRequest): Promise<CityViewResponse> {
  const result = await new CityGetQuery().run({
    player_id,
    city_id
  })
  const place_occupation = await Factory.getOccupationPort().placeView({
    place: {
      kind: 'city',
      id: city_id,
    },
    viewer_id: player_id,
    at: now(),
  })
  const relics = Factory.getRelicContent().by_code
  const upkeep = await cityUpkeepShare({
    city_id,
    player_id,
    at: now(),
  })
  return {
    ...result,
    relic_production_lines: result.relic_production_lines?.map(line => ({
      ...line,
      name: line.revealed ? relics.get(line.relic_code)?.name ?? line.relic_code : null,
    })),
    place_occupation,
    upkeep,
  }
}
