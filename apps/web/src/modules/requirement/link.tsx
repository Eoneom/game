import React from 'react'
import { Link } from '@tanstack/react-router'
import classNames from 'classnames'
import { BuildingCode, DefenseCode, TechnologyCode, TroopCode } from '@eoneom/api-client'

import { formatDetail } from '#ui/shell/detail'

const RouterLink = Link as unknown as React.ComponentType<{
  to: string
  params: Record<string, string>
  search: Record<string, string>
  className?: string
  title?: string
  onClick?: React.MouseEventHandler<HTMLAnchorElement>
  children: React.ReactNode
}>

/** A catalogue entry: the kind of its main panel and its code. */
export type CatalogueEntry =
  | { kind: 'building', code: BuildingCode }
  | { kind: 'technology', code: TechnologyCode }
  | { kind: 'troop', code: TroopCode }
  | { kind: 'defense', code: DefenseCode }

type Props = CatalogueEntry & {
  cityId: string
  className?: string
  title?: string
  children: React.ReactNode
}

/** The catalogue panel and detail of an entry; the Enceinte (a building) lives in the Défense panel (slice 043). The Guide « Y aller » reuses it (slice 078). */
export const catalogueTarget = (entry: CatalogueEntry): { to: string, detail: string } => {
  switch (entry.kind) {
  case 'technology':
    return { to: '/city/$cityId/base/technology', detail: formatDetail('technology', entry.code) }
  case 'troop':
    return { to: '/city/$cityId/base/troop', detail: formatDetail('troop', entry.code) }
  case 'defense':
    return { to: '/city/$cityId/base/defense', detail: formatDetail('defense', entry.code) }
  case 'building':
    return entry.code === BuildingCode.CITY_WALL
      ? { to: '/city/$cityId/base/defense', detail: formatDetail('defense', entry.code) }
      : { to: '/city/$cityId/base/building', detail: formatDetail('building', entry.code) }
  }
}

/**
 * Link to a catalogue entry of a city: opens its main panel with the entry in the detail panel (slices 043, 057).
 * Used by requirements and by `EntityLink` (slice 067).
 */
export const RequirementLink: React.FC<Props> = ({ cityId, className, title, children, ...entry }) => {
  const { to, detail } = catalogueTarget(entry as CatalogueEntry)
  return (
    <RouterLink
      to={to}
      params={{ cityId }}
      search={{ detail }}
      title={title}
      // A link inside a clickable row (report list, movement table) opens the entry, not the row.
      onClick={event => event.stopPropagation()}
      className={classNames('text-inherit underline decoration-dotted underline-offset-2 hover:text-amber', className)}
    >
      {children}
    </RouterLink>
  )
}
