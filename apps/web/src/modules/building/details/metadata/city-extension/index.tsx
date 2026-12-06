import React from 'react'

interface Props {
  level: number
  currentMaximum: number
  nextMaximum: number
  maxLevel: number | null
}

/** Agrandissement (slice 074): the city's building level cap now and after the next level, max level 6. */
export const BuildingDetailsMetadataCityExtension: React.FC<Props> = ({ level, currentMaximum, nextMaximum, maxLevel }) => {
  const atMax = maxLevel !== null && level >= maxLevel
  return <p>
    Plafond de niveaux de la ville : <strong>{currentMaximum}</strong> (niv. {level})
    {atMax
      ? <><br />Niveau maximum atteint</>
      : <> → <strong>{nextMaximum}</strong> (niv. {level + 1})</>}
  </p>
}
