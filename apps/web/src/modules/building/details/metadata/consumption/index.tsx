import React from 'react'

import { ResourceAmount } from '#ui/resource/resource-amount'

interface Props {
  currentConsumption: number
  nextConsumption: number
}

export const BuildingDetailsMetadataConsumption: React.FC<Props> = ({
  currentConsumption,
  nextConsumption
}) => {
  return <>
    <p>
      Consommation actuelle : <ResourceAmount resource="energy" amount={currentConsumption} format="compact" className="font-bold" /><br />
      Consommation suivante : <ResourceAmount resource="energy" amount={nextConsumption} format="compact" className="font-bold" />
    </p>
  </>
}
