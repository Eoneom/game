import React from 'react'
import { BuildingCode } from '@eoneom/api-client'

import { BuildingList } from '#building/list'
import { BuildingDetails } from '#building/details'
import { LayoutPage } from '#ui/layout/page'
import { LayoutDetailsEmpty } from '#ui/layout/details/empty'
import { useGetBuilding, useListBuildings } from '#building/hooks'
import { isBuildingListed } from '#building/layer'
import { Building } from '#types'

interface Props {
  cityId: string
  /** Selected building from the URL (`detail=building:<code>`, slices 043, 057). */
  selectedCode: BuildingCode | null
  onSelect: (code: BuildingCode) => void
}

export const BuildingPage: React.FC<Props> = ({ cityId, selectedCode: requestedCode, onSelect }) => {
  // A building the list hides (another guild's, an undiscovered Reliquaire) does not open from a URL either.
  const { data: list } = useListBuildings(cityId)
  const requested = list?.buildings.find(entry => entry.code === requestedCode)
  const selectedCode = requested && !isBuildingListed(requested) ? null : requestedCode
  const { data: building, isFetching } = useGetBuilding(cityId, selectedCode)

  const details = building ? (
    <BuildingDetails cityId={cityId} building={building as Building} />
  ) : selectedCode && isFetching ? (
    <LayoutDetailsEmpty>Chargement du bâtiment…</LayoutDetailsEmpty>
  ) : (
    <LayoutDetailsEmpty>
      Sélectionnez un bâtiment pour afficher ses détails.
    </LayoutDetailsEmpty>
  )

  return (
    <LayoutPage details={details} detail={{ title: 'Bâtiment', open: Boolean(selectedCode) }}>
      <BuildingList
        cityId={cityId}
        selectedCode={selectedCode}
        onSelect={onSelect}
      />
    </LayoutPage>
  )
}
