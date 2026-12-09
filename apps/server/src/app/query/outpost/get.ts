import { Factory } from '#app/factory'
import { GenericQuery } from '#query/generic'
import { ProductionService } from '#app/service/production'
import type { PlaceOccupationView } from '#core/occupation/view'
import type { ProductionWorldEventLine } from '#core/production/multipliers'
import { OutpostEntity } from '#core/outpost/entity'
import { OutpostError } from '#core/outpost/error'
import { OutpostType } from '#core/outpost/constant/type'
import { CellEntity } from '#core/world/cell/entity'
import { ResourcesService } from '#core/resources/service'
import { ResourceStockEntity } from '#core/resources/resource-stock/entity'
import { Resource, WarehouseCapacity } from '#shared/resource'
import { now } from '#shared/time'

interface OutpostGetQueryRequest {
  player_id: string
  outpost_id: string
}

export interface OutpostGetQueryResponse {
  outpost: OutpostEntity
  cell: CellEntity
  resource_stock: ResourceStockEntity
  earnings_per_second: Resource
  pre_cell_earnings_per_second: Resource
  cell_resource_coefficient: Resource
  technology_production_multiplier: Resource
  faction_production_multiplier: Resource
  /** Slice 076: the world event lines (not in `earnings_per_second`). */
  world_events: ProductionWorldEventLine[]
  warehouses_capacity: WarehouseCapacity
  warehouse_full_in_seconds: WarehouseCapacity
}

export class OutpostGetQuery extends GenericQuery<OutpostGetQueryRequest, OutpostGetQueryResponse> {
  constructor() {
    super({ name: 'outpost:get' })
  }

  protected async get({
    player_id,
    outpost_id
  }: OutpostGetQueryRequest): Promise<OutpostGetQueryResponse> {
    const outpost = await this.repository.outpost.getById(outpost_id)
    if (!outpost.isOwnedBy(player_id)) {
      throw new Error(OutpostError.NOT_OWNER)
    }

    const [
      cell,
      production,
      stock_row,
      warehouses_capacity
    ] = await Promise.all([
      this.repository.cell.getById(outpost.cell_id),
      ProductionService.getOutpostProductionBreakdown({ outpost_id }),
      this.repository.resource_stock.getByCellId({ cell_id: outpost.cell_id }),
      ProductionService.getOutpostWarehousesCapacity({ player_id })
    ])

    let resource_stock = stock_row
    if (outpost.type === OutpostType.PERMANENT) {
      const { stock: stock_as_of_now } = stock_row.gather({
        gather_at_time: now(),
        earnings_per_second: production.earnings_per_second,
        warehouses_capacity
      })
      resource_stock = stock_as_of_now
    }

    const warehouse_full_in_seconds: WarehouseCapacity = {
      plastic: ResourcesService.computeWarehouseFullInSeconds({
        space_remaining: warehouses_capacity.plastic - resource_stock.plastic,
        earnings_per_second: production.earnings_per_second.plastic
      }),
      mushroom: ResourcesService.computeWarehouseFullInSeconds({
        space_remaining: warehouses_capacity.mushroom - resource_stock.mushroom,
        earnings_per_second: production.earnings_per_second.mushroom
      })
    }

    return {
      outpost,
      cell,
      resource_stock,
      earnings_per_second: production.earnings_per_second,
      pre_cell_earnings_per_second: production.pre_cell_earnings_per_second,
      cell_resource_coefficient: production.cell_resource_coefficient,
      technology_production_multiplier: production.technology_production_multiplier,
      faction_production_multiplier: production.faction_production_multiplier,
      world_events: production.world_events ?? [],
      warehouses_capacity,
      warehouse_full_in_seconds
    }
  }
}

export type OutpostViewResponse = OutpostGetQueryResponse & {
  /** Slice 070: the militia, the occupation and the répit, as the viewer sees them. */
  place_occupation: PlaceOccupationView
}

/**
 * The outpost screen read (`GET /outpost/:outpost_id`): `OutpostGetQuery` and the occupation view (slice 073: the
 * handler no longer reads the occupation port).
 */
export async function getOutpostView({
  outpost_id,
  player_id,
}: OutpostGetQueryRequest): Promise<OutpostViewResponse> {
  const result = await new OutpostGetQuery().run({
    outpost_id,
    player_id
  })
  const place_occupation = await Factory.getOccupationPort().placeView({
    place: {
      kind: 'outpost',
      id: outpost_id,
    },
    viewer_id: player_id,
    at: now(),
  })
  return {
    ...result,
    place_occupation,
  }
}
