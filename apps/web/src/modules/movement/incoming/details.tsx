import React from 'react'
import type { TroopIncomingMovement } from '@eoneom/api-client'

import { formatDuration } from '#helpers/duration'
import { useNow } from '#hook/now'
import { LayoutDetailsContent } from '#ui/layout/details/content'
import { TroopTranslations } from '#troop/translations'
import { formatIncomingUnitCount } from '#movement/incoming/translations'
import { IncomingAttacker, IncomingTargetLabel } from '#movement/incoming/target-label'
import { CoordinatesLink } from '#ui/coordinates-link'
import { formatArrivalClock, secondsUntil } from '#movement/clock'
import { IncomingInterceptionLabel } from '#movement/incoming/target-label'
import { interceptSearch, movementSendPath, useActingOrigin } from '#movement/navigation'
import { Link } from '@tanstack/react-router'

const AnyLink = Link as unknown as React.ComponentType<{
  to: string
  search?: Record<string, unknown>
  className?: string
  children: React.ReactNode
}>

/** An incoming attack with its route known (Détection ≥ 2) can be intercepted; hordes never (slice 068 §6.1). */
export const canInterceptIncoming = (movement: TroopIncomingMovement): boolean =>
  movement.kind === 'attack' && Boolean(movement.path) && !movement.world_event_id

interface Props {
  movement: TroopIncomingMovement
}

/**
 * Incoming attack (slice 030) in the details panel of the movements page and the 044 map drawer: built from the
 * cached `GET /troop/movement/incoming` row, fields gated by the Détection level.
 */
export const IncomingMovementDetails: React.FC<Props> = ({ movement }) => {
  const now = useNow()
  const origin = useActingOrigin()
  const remaining = secondsUntil(movement.arrive_at, now)
  const interception = movement.kind === 'interception'

  return (
    <LayoutDetailsContent>
      <h2 className="text-danger">{interception ? 'Interception de vos troupes' : 'Attaque entrante'}</h2>
      <div className="details-block">
        <p className="details-meta">
          {interception ? <IncomingInterceptionLabel target={movement.target} /> : <>Cible : <IncomingTargetLabel target={movement.target} /></>}
        </p>
        {movement.origin ? <p className="details-meta">Origine : <CoordinatesLink coordinates={movement.origin} /></p> : null}
        <p className="details-meta">
          Arrivée dans{' '}
          <span className="font-mono tabular-nums text-danger">{remaining > 0 ? formatDuration(remaining, 'precise') : 'Arrivée…'}</span>
          {' '}·{' '}
          <time className="tabular-nums" dateTime={new Date(movement.arrive_at).toISOString()}>
            {formatArrivalClock(movement.arrive_at, now)}
          </time>
        </p>
        <p className="details-meta">
          Attaquant :{' '}
          <IncomingAttacker attacker={movement.attacker} />
        </p>
        <p className="details-meta">
          Armée : {movement.unit_count !== undefined ? formatIncomingUnitCount(movement.unit_count) : 'Inconnue'}
        </p>
      </div>
      {movement.troops && (
        <>
          <h3>Composition</h3>
          <ul>
            {movement.troops.map(troop => (
              <li key={troop.code}>
                {TroopTranslations[troop.code].name} × {troop.count}
              </li>
            ))}
          </ul>
        </>
      )}
      <p className="text-meta text-label">Ces informations dépendent de votre niveau de Détection.</p>
      {canInterceptIncoming(movement) && origin && (
        <AnyLink
          to={movementSendPath(origin)}
          search={interceptSearch(movement.id)}
          className="inline-block rounded-sm border border-copper bg-copper/30 px-3 py-2 text-meta font-semibold uppercase tracking-wide text-amber hover:bg-copper/50"
        >
          Intercepter
        </AnyLink>
      )}
    </LayoutDetailsContent>
  )
}
