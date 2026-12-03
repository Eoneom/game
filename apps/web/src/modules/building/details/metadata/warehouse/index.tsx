import React from 'react'

import { formatAmount } from '#ui/resource/format'

interface Props {
  currentCapacity: number
  nextCapacity: number
}

/** Capacity per stored resource (the same for each). */
export const BuildingDetailsMetadataWarehouse: React.FC<Props> = ({ currentCapacity, nextCapacity }) => {
  return <>
    <p>
      Capacité actuelle : <strong title={formatAmount(currentCapacity)}>{formatAmount(currentCapacity, 'compact')}</strong><br />
      Capacité suivante : <strong title={formatAmount(nextCapacity)}>{formatAmount(nextCapacity, 'compact')}</strong>
    </p>
  </>
}
