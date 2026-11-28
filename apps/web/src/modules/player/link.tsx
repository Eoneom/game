import React from 'react'
import { Link, useRouterState } from '@tanstack/react-router'
import classNames from 'classnames'
import type { FactionCode } from '@eoneom/api-client'

import { allianceDisplayName } from '#alliance/translations'
import { factionColor } from '#faction/color'
import { useShell } from '#ui/shell/detail-panel'
import { formatDetail } from '#ui/shell/detail'

const RouterLink = Link as unknown as React.ComponentType<{
  to: string
  params?: Record<string, string>
  search?: (previous: Record<string, unknown>) => Record<string, unknown>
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

type LinkLookProps = Omit<Props, 'id' | 'name' | 'alliance_tag'>

const linkLook = ({ faction_code, className }: LinkLookProps) => ({
  className: classNames('hover:underline', !faction_code && 'text-amber', className),
  style: faction_code ? { color: factionColor(faction_code) } : undefined,
})

/** In the game shell: the profile opens in the detail panel next to the current screen (slice 057). */
const DetailPlayerLink: React.FC<Props> = ({ id, name, alliance_tag, onClick, ...look }) => {
  const pathname = useRouterState({ select: state => state.location.pathname })
  return (
    <RouterLink
      to={pathname}
      search={previous => ({ ...previous, detail: formatDetail('player', id) })}
      onClick={onClick}
      {...linkLook(look)}
    >
      {allianceDisplayName(name, alliance_tag)}
    </RouterLink>
  )
}

/** `[TAG] Name` link to a Player's profile (slice 054), used wherever a player name is shown. */
export const PlayerLink: React.FC<Props> = (props) => {
  const shell = useShell()
  if (shell) return <DetailPlayerLink {...props} />
  const { id, name, alliance_tag, onClick, ...look } = props
  return (
    <RouterLink to="/player/$playerId" params={{ playerId: id }} onClick={onClick} {...linkLook(look)}>
      {allianceDisplayName(name, alliance_tag)}
    </RouterLink>
  )
}
