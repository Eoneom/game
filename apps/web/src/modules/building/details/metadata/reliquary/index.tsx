import React from 'react'

interface Props {
  currentTheftProtection: number
  nextTheftProtection: number
  level: number
  maxLevel: number | null
}

const percent = (value: number): string => `−${Math.round(value * 100)} %`

/** Reliquaire (slice 050): theft protection per level and the unlocks, max level 5. */
export const BuildingDetailsMetadataReliquary: React.FC<Props> = ({ currentTheftProtection, nextTheftProtection, level, maxLevel }) => {
  const atMax = maxLevel !== null && level >= maxLevel
  return <p>
    Protection contre le vol : <strong>{percent(currentTheftProtection)}</strong><br />
    {atMax
      ? <>Niveau maximum atteint</>
      : <>Au niveau suivant : <strong>{percent(nextTheftProtection)}</strong></>}
  </p>
}
