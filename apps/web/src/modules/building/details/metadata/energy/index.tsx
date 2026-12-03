import React from 'react'

import { ResourceAmount } from '#ui/resource/resource-amount'

interface Props {
  currentEnergy: number
  nextEnergy: number
}

export const BuildingDetailsMetadataEnergy: React.FC<Props> = ({ currentEnergy, nextEnergy }) => {
  return <>
    <p>
      Énergie actuelle : <ResourceAmount resource="energy" amount={currentEnergy} format="compact" className="font-bold" /><br />
      Énergie suivante : <ResourceAmount resource="energy" amount={nextEnergy} format="compact" className="font-bold" />
    </p>
  </>
}
