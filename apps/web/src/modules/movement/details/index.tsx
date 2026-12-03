import React from 'react'
import { Link } from '@tanstack/react-router'
import { MovementAction, MovementKind } from '@eoneom/api-client'

import { LayoutDetailsContent } from '#ui/layout/details/content'
import { EntityThumb } from '#ui/entity-thumb'
import { formatDuration } from '#helpers/duration'
import { useNow } from '#hook/now'
import { CombatStrategyLabels, MovementActionLabels } from '#movement/translations'
import { TroopTranslations } from '#troop/translations'
import { troopImageSrc } from '#troop/image'
import { Movement } from '#types'
import { CargoIcons } from '#movement/cargo-icons'
import { formatArrivalClock, secondsUntil } from '#movement/clock'
import { formatCellDistance, formatUnitCount, pathSteps, totalUnits } from '#movement/format'
import { LocationLabel, useLocationDirectory } from '#movement/location-label'
import { useShowOnMap } from '#ui/coordinates-link'
import { useListRoutes } from '#route/hooks'
import { CoordinatesLink } from '#ui/coordinates-link'
import { MovementControlButtons } from '#movement/control/buttons'
import { pausedLine } from '#movement/control/paused'

interface Props {
  /** The movement's id (the detail read carries none): « Halte » and « Modifier » act on it (slice 068). */
  movementId: string
  movement: Movement
  /** « Voir sur la carte »: centres the world on the destination, the movement stays open (slice 067). */
  showMapButton?: boolean
}

const pad = (value: number): string => String(value).padStart(2, '0')

/** Centres the world on the destination; the movement stays open in the detail panel. */
const ShowDestinationButton: React.FC<{ movement: Movement }> = ({ movement }) => {
  const showOnMap = useShowOnMap()
  return (
    <button
      type="button"
      onClick={() => showOnMap(movement.destination, { centreOnly: true })}
      className="inline-block cursor-pointer rounded-sm border border-rust/50 px-3 py-1.5 text-meta uppercase tracking-wide text-amber-dim hover:border-rust hover:text-amber"
    >
      Voir sur la carte
    </button>
  )
}

/** Title of a movement: the action, « Retour » for trips home, the convoy leg for exchange convoys. */
const movementTitle = (movement: Movement): string => {
  if (movement.kind === MovementKind.CONVOY) {
    return movement.action === MovementAction.EXCHANGE
      ? 'Convoi de bourse — Livraison'
      : 'Retour des transporteurs'
  }
  if (movement.kind === MovementKind.RETURN) return 'Retour'
  return MovementActionLabels[movement.action]
}

/**
 * Own movement in the details panel (slice 045): route, timing, troops, cargo, strategy. Also mounted by the map
 * drawer of slice 044.
 */
export const MovementDetails: React.FC<Props> = ({ movementId, movement, showMapButton }) => {
  const now = useNow()
  const directory = useLocationDirectory()
  // Slice 061: a trip of a resource route (or its carriers' return trip) names its route.
  const { data: routes } = useListRoutes()
  const routeName = movement.route_id ? routes?.find(route => route.id === movement.route_id)?.name : undefined
  const remaining = secondsUntil(movement.arrive_at, now)
  const started = new Date(movement.arrive_at)

  const status = movement.battle_id
    ? `En bataille depuis ${pad(started.getHours())}:${pad(started.getMinutes())}`
    : movement.kind === MovementKind.RETURN || (movement.kind === MovementKind.CONVOY && movement.action !== MovementAction.EXCHANGE)
      ? 'Retour en cours'
      : movement.site_event?.status === 'pending' ? 'En attente d\'ordres sur le site' : 'En route'

  return (
    <LayoutDetailsContent>
      <h2>{movementTitle(movement)}</h2>
      <p className={movement.battle_id ? 'text-danger' : 'text-amber'}>{status}</p>
      {movement.route_id && <p className="details-meta"><span aria-hidden>⟳ </span>Route : {routeName ?? 'route supprimée'}</p>}
      {movement.site && (
        <p className="details-meta">
          Expédition : {movement.site.name}
          {movement.site_event?.status === 'pending' && (
            <>
              {' · '}
              <Link to="/expedition/$siteEventId" params={{ siteEventId: movement.site_event.id }} className="text-amber underline">Décider</Link>
            </>
          )}
        </p>
      )}

      <div className="details-block space-y-1">
        <p className="details-meta">
          <LocationLabel coordinates={movement.origin} directory={directory} />
          <span aria-hidden> → </span>
          <span className="sr-only"> vers </span>
          <LocationLabel coordinates={movement.destination} directory={directory} />
        </p>
        <p className="details-meta">Itinéraire : {formatCellDistance(pathSteps(movement.path))}</p>
        {movement.current && !movement.battle_id && (
          <p className="details-meta">Position actuelle <CoordinatesLink coordinates={movement.current.coordinates} /></p>
        )}
        {movement.paused_until !== null && movement.paused_until > now && (
          <p className="details-meta text-amber">{pausedLine(movement, now)}</p>
        )}
        {movement.action === MovementAction.INTERCEPT && (
          <p className="details-meta">
            Rencontre prévue en <CoordinatesLink coordinates={movement.destination} />, vos troupes y attendront leur cible.
          </p>
        )}
        {!movement.battle_id && (
          <p className="details-meta">
            Arrivée dans{' '}
            <span className="font-mono tabular-nums text-amber">{remaining > 0 ? formatDuration(remaining, 'precise') : 'Arrivée…'}</span>
          </p>
        )}
        {Number.isFinite(movement.departure_at) && (
          <p className="details-meta">
            Départ :{' '}
            <time className="tabular-nums" dateTime={new Date(movement.departure_at).toISOString()}>
              {pad(new Date(movement.departure_at).getHours())}:{pad(new Date(movement.departure_at).getMinutes())}
            </time>
          </p>
        )}
        <p className="details-meta">
          {movement.battle_id ? 'Début de la bataille' : 'Arrivée prévue'} :{' '}
          <time className="tabular-nums" dateTime={started.toISOString()}>
            {started.toLocaleDateString('fr-FR')} {formatArrivalClock(movement.arrive_at, movement.arrive_at)}
          </time>
        </p>
        {movement.combat_strategy && (
          <p className="details-meta">Stratégie : {CombatStrategyLabels[movement.combat_strategy]}</p>
        )}
      </div>

      <h3>Troupes · {formatUnitCount(totalUnits(movement.troops))}</h3>
      <ul className="!list-none !pl-0 space-y-1">
        {movement.troops.map(troop => {
          const { name } = TroopTranslations[troop.code]
          return (
            <li key={troop.code} className="flex items-center gap-2">
              <EntityThumb src={troopImageSrc(troop.code)} alt="" size="sm" />
              <span className="flex-1">{name}</span>
              <span className="font-mono tabular-nums text-amber">{troop.count}</span>
            </li>
          )
        })}
      </ul>

      <h3>Cargaison</h3>
      <p><CargoIcons resources={movement.resources} /></p>

      {movement.kind !== MovementKind.CONVOY && (
        <div className="details-block">
          <MovementControlButtons movement={{ ...movement, id: movementId }} directory={directory} />
        </div>
      )}

      {movement.kind === MovementKind.CONVOY && (
        <p className="details-meta">
          Convoi de la bourse de faction : il ne peut être ni modifié ni intercepté.
        </p>
      )}

      {showMapButton && <ShowDestinationButton movement={movement} />}
    </LayoutDetailsContent>
  )
}
