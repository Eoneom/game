import React from 'react'
import { Resource } from '@eoneom/api-client'

import { ResourceList } from '#ui/resource/resource-list'

interface Props {
  currentSheltered: Resource
  nextSheltered: Resource
}

const ShelteredLine: React.FC<{ label: string, sheltered: Resource }> = ({ label, sheltered }) => {
  return <>
    {label} : <ResourceList amounts={sheltered} format="compact" zeros />
  </>
}

export const BuildingDetailsMetadataShelter: React.FC<Props> = ({ currentSheltered, nextSheltered }) => {
  return <p>
    <ShelteredLine label="Protégé actuellement" sheltered={currentSheltered} /><br />
    <ShelteredLine label="Au niveau suivant" sheltered={nextSheltered} />
  </p>
}
