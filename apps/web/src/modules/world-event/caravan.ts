import { exchange_lot_size, type ExchangeResource } from '@eoneom/api-client'

import type { MovementSendCargo } from '#movement/send/search'

type Caravan = { resource: ExchangeResource, price: number, remaining_lots: number, player_remaining_lots: number }

const lotsOf = (caravan: Caravan, amount: number): number => Math.floor(amount / exchange_lot_size[caravan.resource])

/**
 * Cargo of a caravan sale (slice 053): only the demanded resource, in whole lots, capped by the player's remaining
 * share (and the caravan's remaining demand); everything else at 0.
 */
export const caravanCargo = ({ cargo, caravan }: { cargo: MovementSendCargo, caravan: Caravan }): MovementSendCargo => {
  const lots = Math.min(lotsOf(caravan, cargo[caravan.resource]), caravan.player_remaining_lots, caravan.remaining_lots)
  return {
    plastic: 0,
    mushroom: 0,
    plasma: 0,
    water: 0,
    [caravan.resource]: Math.max(0, lots) * exchange_lot_size[caravan.resource],
  }
}

/** Input maximums of the cargo step: the demanded resource only, never above the player's share. */
export const caravanCargoMaximums = ({ max, caravan }: { max: MovementSendCargo, caravan: Caravan }): MovementSendCargo => ({
  plastic: 0,
  mushroom: 0,
  plasma: 0,
  water: 0,
  [caravan.resource]: Math.min(lotsOf(caravan, max[caravan.resource]), caravan.player_remaining_lots, caravan.remaining_lots)
    * exchange_lot_size[caravan.resource],
})

/** « Recette estimée » in water, if every lot sells. */
export const caravanRevenue = ({ cargo, caravan }: { cargo: MovementSendCargo, caravan: Caravan }): number =>
  lotsOf(caravan, cargo[caravan.resource]) * caravan.price
