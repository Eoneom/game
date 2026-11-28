import React from 'react'
import { Link } from '@tanstack/react-router'
import classNames from 'classnames'
import type { FactionCode } from '@eoneom/api-client'

import { allianceDisplayName } from '#alliance/translations'
import { factionColor } from '#faction/color'

const RouterLink = Link as unknown as React.ComponentType<{
  to: string
  params?: Record<string, string>
  className?: string
  style?: React.CSSProperties
  onClick?: React.MouseEventHandler<HTMLAnchorElement>
  children: React.ReactNode
}>

interface Props {
  id: string
  /** Plain name, or an already formatted `[TAG] Name` when `alliance_tag` is left out. */
  name: string
  alliance_tag?: string | null
  /** Faction colour of the name; the default link colour without it. */
  faction_code?: FactionCode
  className?: string
  onClick?: React.MouseEventHandler<HTMLAnchorElement>
}

/** `[TAG] Name` link to a Player's profile (slice 054), used wherever a player name is shown. */
export const PlayerLink: React.FC<Props> = ({ id, name, alliance_tag, faction_code, className, onClick }) => (
  <RouterLink
    to="/player/$playerId"
    params={{ playerId: id }}
    className={classNames('hover:underline', !faction_code && 'text-amber', className)}
    style={faction_code ? { color: factionColor(faction_code) } : undefined}
    onClick={onClick}
  >
    {allianceDisplayName(name, alliance_tag)}
  </RouterLink>
)
