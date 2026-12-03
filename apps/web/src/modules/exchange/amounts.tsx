import React from 'react'
import { ExchangeResource, exchange_lot_size } from '@eoneom/api-client'

import { ResourceAmount } from '#ui/resource/resource-amount'

/** « 12 [eau pure] / lot » (slice 067: prices with the water icon). */
export const ExchangePrice: React.FC<{ price: number, className?: string }> = ({ price, className }) => (
  <span className={className}><ResourceAmount resource="water" amount={price} /> / lot</span>
)

/** « 1 lot = 100 [plastique] ». */
export const ExchangeLotSize: React.FC<{ resource: ExchangeResource }> = ({ resource }) => (
  <>1 lot = <ResourceAmount resource={resource} amount={exchange_lot_size[resource]} /></>
)

/** « 3 lots (300 [champignon]) ». */
export const ExchangeLots: React.FC<{ resource: ExchangeResource, lots: number }> = ({ resource, lots }) => (
  <>{lots} lot{lots > 1 ? 's' : ''} (<ResourceAmount resource={resource} amount={lots * exchange_lot_size[resource]} />)</>
)
