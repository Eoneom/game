import { Factory } from '#adapter/factory'
import type { TributeEntry } from '#app/port/occupation'
import type { SettlementRef } from '#app/port/repository/occupation'
import { ResourceStockEntity } from '#core/resources/resource-stock/entity'
import type {
  Resource,
  WarehouseCapacity,
} from '#shared/resource'

/** One city or permanent outpost of a gathering pulse, with what it produces now. */
export interface GatheringSettlement {
  place: SettlementRef
  /** The owner, told by the `*ResourcesGathered` event. */
  player_id: string
  stock: ResourceStockEntity
  earnings_per_second: Resource
  warehouses_capacity: WarehouseCapacity
}

const placeKey = ({
  kind,
  id,
}: SettlementRef): string => `${kind}:${id}`

/**
 * Stocks are `integer` columns. A tribute takes a fractional share of what was produced, so the stock left is rounded
 * to the nearest unit before it is written (slice 072 §4.3).
 */
const inWholeUnits = (stock: ResourceStockEntity): ResourceStockEntity => ResourceStockEntity.create({
  id: stock.id,
  cell_id: stock.cell_id,
  plastic: Math.round(stock.plastic),
  mushroom: Math.round(stock.mushroom),
  plasma: Math.round(stock.plasma),
  water: Math.round(stock.water),
  last_plastic_gather: stock.last_plastic_gather,
  last_mushroom_gather: stock.last_mushroom_gather,
  last_plasma_gather: stock.last_plasma_gather,
  last_water_gather: stock.last_water_gather,
})

/**
 * The body of a gathering pulse (slice 072 §4.2), once the inputs are loaded: gathers each stock up to its warehouses,
 * takes the tribute of the occupied places only (070 §4.1), and writes every changed stock in one query. Returns the
 * settlements whose stock changed, in the order given, for their `*ResourcesGathered` events.
 */
export async function gatherSettlements({
  settlements,
  gather_at_time,
}: {
  settlements: GatheringSettlement[]
  gather_at_time: number
}): Promise<GatheringSettlement[]> {
  const gathered = settlements.flatMap(settlement => {
    const {
      stock,
      updated,
    } = settlement.stock.gather({
      gather_at_time,
      earnings_per_second: settlement.earnings_per_second,
      warehouses_capacity: settlement.warehouses_capacity,
    })
    return updated
      ? [
        {
          settlement,
          gathered: stock,
        },
      ]
      : []
  })
  if (gathered.length === 0) {
    return []
  }

  const occupation_port = Factory.getOccupationPort()
  const occupations = new Map((await occupation_port.openAtPlaces(gathered.map(({ settlement }) => settlement.place))).map(occupation => [
    placeKey({
      kind: occupation.location_kind,
      id: occupation.location_id,
    }),
    occupation,
  ]))
  const entries: TributeEntry[] = gathered.flatMap(({
    settlement: {
      place,
      stock,
      earnings_per_second,
    },
    gathered: next,
  }) => {
    const occupation = occupations.get(placeKey(place))
    return occupation
      ? [
        {
          occupation,
          produced: {
            plastic: Math.max(0, next.plastic - stock.plastic),
            mushroom: Math.max(0, next.mushroom - stock.mushroom),
            plasma: Math.max(0, next.plasma - stock.plasma),
            water: Math.max(0, next.water - stock.water),
          },
          earnings_per_second,
        },
      ]
      : []
  })
  const tributes = entries.length > 0
    ? await occupation_port.collectTributes({
      entries,
      at: gather_at_time,
    })
    : new Map<string, Resource>()

  await Factory.getRepository().resource_stock.updateMany(gathered.map(({
    settlement,
    gathered: next,
  }) => {
    const occupation = occupations.get(placeKey(settlement.place))
    const tribute = occupation ? tributes.get(occupation.id) : undefined
    return inWholeUnits(tribute && tribute.plastic + tribute.mushroom + tribute.plasma + tribute.water > 0
      ? next.purchase({ resource: tribute })
      : next)
  }))
  return gathered.map(({ settlement }) => settlement)
}
