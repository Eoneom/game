import React from 'react'
import { Link } from '@tanstack/react-router'
import type { WorldSightingMovement } from '@eoneom/api-client'

import { allianceDisplayName } from '#alliance/translations'
import { FactionTranslations } from '#faction/translations'
import { MovementOrigin, interceptSearch, movementSendPath } from '#movement/navigation'

const AnyLink = Link as unknown as React.ComponentType<{
  to: string
  search?: Record<string, unknown>
  className?: string
  children: React.ReactNode
}>

/** Why a sighted movement cannot be intercepted (slice 068 §15), `null` when it can. */
export const sightingInterceptBlocker = (sighting: Pick<WorldSightingMovement, 'relation'>): string | null => {
  if (sighting.relation === 'ally') return 'Allié'
  if (sighting.relation === 'faction') return 'Même faction'
  if (sighting.relation === 'system') return 'Mouvement du monde'
  return null
}

/** A foreign movement in view (slice 068): its owner, and « Intercepter » (the wizard prefilled) or why not. */
export const MapDrawerSighting: React.FC<{ origin: MovementOrigin, sighting: WorldSightingMovement | undefined }> = ({ origin, sighting }) => {
  if (!sighting) return <p className="text-body text-label">Ce mouvement n&apos;est plus en vue.</p>
  const blocker = sightingInterceptBlocker(sighting)
  return (
    <div className="space-y-3">
      <p className="m-0 text-body text-ink">
        Troupes de {allianceDisplayName(sighting.owner.name, sighting.owner.alliance_tag)}
        {' · '}{FactionTranslations[sighting.owner.faction_code].name}
      </p>
      {blocker ? (
        <p className="m-0 text-meta text-label">Interception impossible : {blocker}</p>
      ) : (
        <AnyLink
          to={movementSendPath(origin)}
          search={interceptSearch(sighting.id)}
          className="inline-block rounded-sm border border-copper bg-copper/30 px-3 py-2 text-meta font-semibold uppercase tracking-wide text-amber hover:bg-copper/50"
        >
          Intercepter
        </AnyLink>
      )}
    </div>
  )
}
