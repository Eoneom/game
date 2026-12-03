import React from 'react'

import { formatExactHourly, formatHourlyEarnings } from '#helpers/number'

interface Props {
  currentProduction: number
  nextProduction: number
}

export const BuildingDetailsMetadataProduction: React.FC<Props> = ({ currentProduction, nextProduction }) => {
  return <>
    <p>
      Production actuelle: <strong title={formatExactHourly(currentProduction)}>{formatHourlyEarnings(currentProduction)}</strong><br />
      Production suivante: <strong title={formatExactHourly(nextProduction)}>{formatHourlyEarnings(nextProduction)}</strong>
    </p>
  </>
}
