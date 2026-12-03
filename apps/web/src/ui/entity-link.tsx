import React from 'react'

import { BuildingTranslations } from '#building/translations'
import { buildingImageSrc } from '#building/image'
import { DefenseTranslations } from '#defense/translations'
import { defenseImageSrc } from '#defense/image'
import { useOptionalLocation } from '#location/context'
import { CatalogueEntry, RequirementLink } from '#requirement/link'
import { TechnologyTranslations } from '#technology/translations'
import { technologyImageSrc } from '#technology/image'
import { TroopTranslations } from '#troop/translations'
import { troopImageSrc } from '#troop/image'
import { EntityThumb } from '#ui/entity-thumb'

/** The French name of a catalogue entry. */
export const entityName = (entry: CatalogueEntry): string => {
  switch (entry.kind) {
    case 'building': return BuildingTranslations[entry.code]?.name ?? entry.code
    case 'technology': return TechnologyTranslations[entry.code]?.name ?? entry.code
    case 'troop': return TroopTranslations[entry.code]?.name ?? entry.code
    case 'defense': return DefenseTranslations[entry.code]?.name ?? entry.code
  }
}

const entityImageSrc = (entry: CatalogueEntry): string => {
  switch (entry.kind) {
    case 'building': return buildingImageSrc(entry.code)
    case 'technology': return technologyImageSrc(entry.code)
    case 'troop': return troopImageSrc(entry.code)
    case 'defense': return defenseImageSrc(entry.code)
  }
}

interface Look {
  /** A 40 px thumbnail before the name, where the row has room. */
  thumb?: boolean
  /** Text instead of the entry's name (« Mine niv. 4 »). */
  children?: React.ReactNode
  className?: string
}

type Props = CatalogueEntry & Look & {
  /** The city whose catalogue opens; the current location's city when left out, `null` for plain text. */
  cityId?: string | null
}

const EntityLinkIn: React.FC<{ entry: CatalogueEntry, city: string | null } & Look> = ({ entry, city, thumb = false, children, className }) => {
  const name = children ?? entityName(entry)
  const label = city
    ? <RequirementLink {...entry} cityId={city} className={className}>{name}</RequirementLink>
    : <span className={className}>{name}</span>
  if (!thumb) return label
  return (
    <span className="inline-flex items-center gap-2">
      <EntityThumb src={entityImageSrc(entry)} alt="" size="sm" />
      {label}
    </span>
  )
}

/** In the current location's city, if any. */
const EntityLinkHere: React.FC<{ entry: CatalogueEntry } & Look> = (props) => {
  const location = useOptionalLocation()
  return <EntityLinkIn {...props} city={location?.cityId ?? null} />
}

/**
 * A unit, building, technology or defense name that opens its catalogue detail (slice 067 §3.7). The catalogue needs a
 * city: outside one (outpost, no location) the name stays text.
 */
export const EntityLink: React.FC<Props> = ({ cityId, thumb, children, className, ...rest }) => {
  const entry = rest as CatalogueEntry
  const look = { thumb, children, className }
  return cityId !== undefined ? <EntityLinkIn entry={entry} city={cityId} {...look} /> : <EntityLinkHere entry={entry} {...look} />
}
