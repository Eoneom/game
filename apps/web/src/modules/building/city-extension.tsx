import React from 'react'
import { CITY_EXTENSION_MAX_LEVEL, cityMaximumBuildingLevels } from '@eoneom/api-client'

/** The Agrandissement has reached level 6 (slice 074). */
export const isCityExtensionAtMaxLevel = (level: number): boolean => level >= CITY_EXTENSION_MAX_LEVEL

/** Agrandissement card line (slice 074): « Plafond : 200 → 250 niveaux », the cap alone at the maximum level. */
export const CityExtensionCardCap: React.FC<{ level: number }> = ({ level }) => (
  <p className="m-0 text-meta text-amber-dim">
    Plafond : <span className="font-mono text-amber">{cityMaximumBuildingLevels(level)}</span>
    {isCityExtensionAtMaxLevel(level)
      ? null
      : <> → <span className="font-mono text-amber">{cityMaximumBuildingLevels(level + 1)}</span></>}
    {' '}niveaux
  </p>
)
