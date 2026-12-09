import React from 'react'
import { Link } from '@tanstack/react-router'

import { useLocation } from '#location/context'
import { upkeepBadgeLabel } from '#troop/upkeep/format'
import { useUpkeep } from '#troop/upkeep/hooks'

const RouterLink = Link as unknown as React.ComponentType<{
  to: string
  className?: string
  title?: string
  children: React.ReactNode
}>

const badgeClass = 'inline-flex shrink-0 items-center gap-1.5 rounded-sm border px-2 py-1 text-caption no-underline hover:no-underline'

/**
 * Slice 077 §9: « Réserves 9 h », « Pénurie » or « Désertions » next to the event and guild badges, during `deficit`,
 * `shortage` and `desertion`. It opens the troop page, where the « Entretien de l'armée » card sits.
 */
export const HudUpkeepBadge: React.FC = () => {
  const { cityId, outpostId } = useLocation()
  const { data: view } = useUpkeep()
  const label = view ? upkeepBadgeLabel(view) : null
  if (!view || !label) return null
  const to = cityId ? `/city/${cityId}/base/troop` : outpostId ? `/outpost/${outpostId}/troop` : null
  const tone = view.status === 'deficit' ? 'border-copper/70 bg-plate text-amber-dim hover:text-amber' : 'border-danger/70 bg-danger-deep/40 text-ink'
  const className = `${badgeClass} ${tone}`
  const title = 'Entretien de l\'armée'
  return to
    ? <RouterLink to={to} className={className} title={title}>{label}</RouterLink>
    : <span className={className} title={title}>{label}</span>
}
