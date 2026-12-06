import { Factory } from '#app/factory'
import type { TributeEntry } from '#app/port/occupation'
import type { SettlementRef } from '#app/port/repository/occupation'
import type { GatheredCredit } from '#app/port/repository/resource-stock'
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
 * to the nearest unit before the delta is computed (slice 072 §4.3).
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
 * What the pulse adds to a stock it read as `before`, written as a delta so a spend committed meanwhile is kept
 * (`ResourceStockRepository.creditGathered`). The tribute never takes more than was produced, so each delta is ≥ 0.
 */
const gatheredCredit = ({
  before,
  after,
  warehouses_capacity,
}: {
  before: ResourceStockEntity
  after: ResourceStockEntity
  warehouses_capacity: WarehouseCapacity
}): GatheredCredit => ({
  stock_id: before.id,
  gathered: {
    plastic: Math.max(0, after.plastic - before.plastic),
    mushroom: Math.max(0, after.mushroom - before.mushroom),
    plasma: Math.max(0, after.plasma - before.plasma),
    water: Math.max(0, after.water - before.water),
  },
  capacity: {
    plastic: Math.floor(warehouses_capacity.plastic),
    mushroom: Math.floor(warehouses_capacity.mushroom),
  },
  last_plastic_gather: after.last_plastic_gather,
  last_mushroom_gather: after.last_mushroom_gather,
  last_plasma_gather: after.last_plasma_gather,
  last_water_gather: after.last_water_gather,
})

/**
 * The body of a gathering pulse (slice 072 §4.2), once the inputs are loaded: gathers each stock up to its warehouses
 * (slice 006, gathering precision fix), takes the tribute of the occupied places whose stock grew (070 §4.1), and
 * credits every stock that must be written in one query. A stock is written when an amount grew, when the clock of a
 * producing resource moved (a full warehouse) or when an idle clock lags by a minute; only the stocks that grew are
 * returned, in the order given, for their `*ResourcesGathered` events.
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
      changed,
      write,
    } = settlement.stock.gather({
      gather_at_time,
      earnings_per_second: settlement.earnings_per_second,
      warehouses_capacity: settlement.warehouses_capacity,
    })
    return write
      ? [
        {
          settlement,
          gathered: stock,
          changed,
        },
      ]
      : []
  })
  if (gathered.length === 0) {
    return []
  }
  const changed = gathered.filter(entry => entry.changed)

  const occupation_port = Factory.getOccupationPort()
  const occupations = new Map(changed.length > 0
    ? (await occupation_port.openAtPlaces(changed.map(({ settlement }) => settlement.place))).map(occupation => [
      placeKey({
        kind: occupation.location_kind,
        id: occupation.location_id,
      }),
      occupation,
    ])
    : [])
  const entries: TributeEntry[] = changed.flatMap(({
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

  await Factory.getRepository().resource_stock.creditGathered(gathered.map(({
    settlement,
    gathered: next,
  }) => {
    const occupation = occupations.get(placeKey(settlement.place))
    const tribute = occupation ? tributes.get(occupation.id) : undefined
    return gatheredCredit({
      before: settlement.stock,
      after: inWholeUnits(tribute && tribute.plastic + tribute.mushroom + tribute.plasma + tribute.water > 0
        ? next.purchase({ resource: tribute })
        : next),
      warehouses_capacity: settlement.warehouses_capacity,
    })
  }))
  return changed.map(({ settlement }) => settlement)
}
