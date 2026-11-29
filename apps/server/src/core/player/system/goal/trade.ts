import { exchange_lot_size } from '#core/exchange/constant/lot'
import { ExchangeResource } from '#core/exchange/value/resource'
import { ExchangeSide } from '#core/exchange/value/side'
import {
  SYSTEM_TRADE_BUY_BLOCKED_HOURS,
  SYSTEM_TRADE_BUY_MAX_PRICE_RATIO,
  SYSTEM_TRADE_MAX_COMMIT_SHARE,
  SYSTEM_TRADE_MAX_OPEN_ORDERS_PER_CITY,
  SYSTEM_TRADE_ORDER_RENEW_HOURS,
  SYSTEM_TRADE_SELL_FILL_RATIO,
  SYSTEM_TRADE_SELL_LOTS,
} from '#core/player/system/constants'
import type {
  AiMarket,
  AiOpenOrder,
} from '#core/player/system/goal/type'
import { gameHoursMs } from '#core/player/system/goal/roster'
import type { Resource } from '#shared/resource'

type TradeOrderDecision = {
  side: ExchangeSide
  resource: ExchangeResource
  lots: number
  price: number
}

const TRADED: readonly ExchangeResource[] = [
  ExchangeResource.PLASTIC,
  ExchangeResource.MUSHROOM,
]

/** Open orders older than 12 game hours: cancelled and replaced (slice 058 §4). */
export function ordersToRenew(orders: readonly AiOpenOrder[], now: number): AiOpenOrder[] {
  return orders.filter(order => now - order.created_at >= gameHoursMs(SYSTEM_TRADE_ORDER_RENEW_HOURS))
}

/** Last trade price, or the profile default when the book never traded. */
function referencePrice(market: AiMarket, resource: ExchangeResource, default_price: number): number {
  return market.last_price[resource] ?? default_price
}

const committed = (orders: readonly AiOpenOrder[], side: ExchangeSide, resource: ExchangeResource | null): number => orders
  .filter(order => order.side === side && (resource === null || order.resource === resource))
  .reduce((sum, order) => sum + (order.lots - order.filled_lots) * (side === ExchangeSide.SELL ? exchange_lot_size[order.resource] : order.price), 0)

/**
 * Sell: a resource above 70 % of the warehouse that no goal needs within 6 h, a few lots at the best bid (or the
 * reference price), at most 30 % of its stock committed to orders. Buy: a deficit that blocked the top goal for 2 h,
 * at up to 110 % of the reference price, at most 30 % of the water committed. At most 2 open orders per city.
 */
export function decideTradeOrder({
  stock,
  capacity,
  needs,
  open_orders_in_city,
  trading_post_level,
  orders,
  market,
  default_prices,
  blocked_since,
  now,
}: {
  stock: Resource
  capacity: { plastic: number, mushroom: number }
  /** What the active goals need within 6 h. */
  needs: Resource
  open_orders_in_city: number
  trading_post_level: number
  /** Every open order of the AI (commitment limits). */
  orders: readonly AiOpenOrder[]
  market: AiMarket
  default_prices: Record<ExchangeResource, number>
  /** Since when each resource has blocked the top goal. */
  blocked_since: Partial<Record<ExchangeResource, number>>
  now: number
}): TradeOrderDecision | null {
  if (trading_post_level < 1 || open_orders_in_city >= Math.min(SYSTEM_TRADE_MAX_OPEN_ORDERS_PER_CITY, trading_post_level)) {
    return null
  }

  for (const resource of TRADED) {
    const since = blocked_since[resource]
    if (since === undefined || now - since < gameHoursMs(SYSTEM_TRADE_BUY_BLOCKED_HOURS)) {
      continue
    }
    if (orders.some(order => order.side === ExchangeSide.BUY && order.resource === resource)) {
      continue
    }
    const missing = Math.max(0, needs[resource] - stock[resource])
    const price = Math.floor(referencePrice(market, resource, default_prices[resource]) * SYSTEM_TRADE_BUY_MAX_PRICE_RATIO)
    if (missing <= 0 || price <= 0) {
      continue
    }
    const water_budget = stock.water * SYSTEM_TRADE_MAX_COMMIT_SHARE - committed(orders, ExchangeSide.BUY, null)
    const lots = Math.min(Math.ceil(missing / exchange_lot_size[resource]), Math.floor(water_budget / price))
    if (lots >= 1) {
      return {
        side: ExchangeSide.BUY,
        resource,
        lots,
        price,
      }
    }
  }

  for (const resource of TRADED) {
    const key = resource as 'plastic' | 'mushroom'
    if (stock[key] < capacity[key] * SYSTEM_TRADE_SELL_FILL_RATIO) {
      continue
    }
    const surplus = stock[key] - Math.max(needs[key], capacity[key] * 0.5)
    const room = stock[key] * SYSTEM_TRADE_MAX_COMMIT_SHARE - committed(orders, ExchangeSide.SELL, resource)
    const lots = Math.min(SYSTEM_TRADE_SELL_LOTS, Math.floor(Math.min(surplus, room) / exchange_lot_size[resource]))
    if (lots < 1) {
      continue
    }
    return {
      side: ExchangeSide.SELL,
      resource,
      lots,
      price: market.best_bid[resource] ?? referencePrice(market, resource, default_prices[resource]),
    }
  }
  return null
}

/** Lots a caravan buying `resource` may take from a surplus: whole lots, within what it still buys. */
export function caravanLots({
  stock,
  capacity,
  needs,
  resource,
  lots_left,
}: {
  stock: Resource
  capacity: { plastic: number, mushroom: number }
  needs: Resource
  resource: ExchangeResource
  lots_left: number
}): number {
  if (resource === ExchangeResource.PLASMA) {
    return 0
  }
  const key = resource as 'plastic' | 'mushroom'
  if (stock[key] < capacity[key] * SYSTEM_TRADE_SELL_FILL_RATIO) {
    return 0
  }
  const surplus = stock[key] - Math.max(needs[key], capacity[key] * 0.5)
  return Math.max(0, Math.min(lots_left, SYSTEM_TRADE_SELL_LOTS, Math.floor(surplus / exchange_lot_size[resource])))
}
