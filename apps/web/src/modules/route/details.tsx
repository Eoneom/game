import React from 'react'
import type { RouteHistoryItem, RouteItem } from '@eoneom/api-client'

import { formatDate } from '#helpers/transform'
import { useNow } from '#hook/now'
import { TroopTranslations } from '#troop/translations'
import { Button } from '#ui/button'
import { ConfirmButton } from '#ui/confirm-button'
import { useDeleteRoute, usePauseRoute, useResumeRoute } from '#route/hooks'
import {
  RouteSkipReasonLabels,
  RouteTripOutcomeLabels,
  formatRouteStatus,
} from '#route/format'
import { RouteCargoList, RouteEndpointLabel, RouteRuleLabel } from '#route/labels'
import { ResourceList } from '#ui/resource/resource-list'

const Line: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div className="flex flex-wrap gap-x-2">
    <dt className="text-label">{label}</dt>
    <dd className="m-0 text-ink">{children}</dd>
  </div>
)

const HistoryLine: React.FC<{ entry: RouteHistoryItem }> = ({ entry }) => {
  if (entry.kind === 'skip') {
    return (
      <li className="text-muted">
        <span className="font-mono tabular-nums">{formatDate(entry.at)}</span> · Départ sauté : {RouteSkipReasonLabels[entry.reason]}
        {entry.count > 1 ? ` (× ${entry.count})` : ''}
      </li>
    )
  }
  return (
    <li className="text-ink">
      <span className="font-mono tabular-nums">{formatDate(entry.at)}</span> · Convoi : <ResourceList amounts={entry.sent} />
      {entry.outcome === null
        ? <span className="text-label"> · en route</span>
        : (
          <span className="text-label">
            {' '}· {RouteTripOutcomeLabels[entry.outcome]}{entry.delivered ? <> : <ResourceList amounts={entry.delivered} /></> : null}
          </span>
        )}
    </li>
  )
}

/** Route actions shared by the row and the detail panel: pause / resume, edit, delete. */
export const RouteActions: React.FC<{ route: RouteItem; onEdit: () => void; onDeleted?: () => void; compact?: boolean }> = ({
  route,
  onEdit,
  onDeleted,
  compact = false,
}) => {
  const pause = usePauseRoute()
  const resume = useResumeRoute()
  const remove = useDeleteRoute()
  const pending = pause.isPending || resume.isPending || remove.isPending
  const size = compact ? 'px-2 py-1' : undefined
  return (
    <div className="flex flex-wrap gap-1.5" onClick={event => event.stopPropagation()}>
      {route.state === 'active'
        ? <Button variant="ghost" className={size} disabled={pending} onClick={() => pause.mutate(route.id)}>Pause</Button>
        : <Button variant="ghost" className={size} disabled={pending} onClick={() => resume.mutate(route.id)}>Reprendre</Button>}
      <Button variant="ghost" className={size} disabled={pending} onClick={onEdit}>Modifier</Button>
      <ConfirmButton
        variant="danger"
        buttonClassName={size}
        disabled={pending}
        consequence="Ses transporteurs seront libérés."
        onConfirm={() => remove.mutate(route.id, { onSuccess: () => onDeleted?.() })}
      >
        Supprimer
      </ConfirmButton>
    </div>
  )
}

/** A route in the detail panel (§7): definition, state, actions and its history of trips and skips. */
export const RouteDetails: React.FC<{ route: RouteItem; onEdit: () => void; onDeleted: () => void }> = ({ route, onEdit, onDeleted }) => {
  const now = useNow()
  return (
    <div className="space-y-4 text-meta">
      <header className="space-y-1">
        <h2 className="m-0 text-heading text-amber">{route.name}</h2>
        <p className="m-0 text-ink"><RouteEndpointLabel endpoint={route.origin} /> → <RouteEndpointLabel endpoint={route.destination} /></p>
        <p className={`m-0 ${route.state === 'paused' ? 'text-danger' : 'text-label'}`} role="status">{formatRouteStatus(route, now)}</p>
      </header>
      <dl className="m-0 space-y-1">
        <Line label="Chargement"><RouteCargoList cargo={route.cargo} /></Line>
        <Line label="Transporteurs">
          {route.carriers.length
            ? route.carriers.map(carrier => `${TroopTranslations[carrier.code].name} × ${carrier.count}`).join(' · ')
            : 'aucun'}
          {' '}(capacité {route.capacity.toLocaleString('fr-FR')})
        </Line>
        <Line label="Départ"><RouteRuleLabel rule={route.rule} /></Line>
        {route.last_departure_at !== null && <Line label="Dernier départ">{formatDate(route.last_departure_at)}</Line>}
      </dl>
      <RouteActions route={route} onEdit={onEdit} onDeleted={onDeleted} />
      <section className="space-y-1">
        <h3 className="m-0 text-caption uppercase tracking-wider text-label">Historique</h3>
        {route.history.length === 0
          ? <p className="m-0 text-muted">Aucun convoi pour l’instant.</p>
          : <ul className="m-0 list-none space-y-1 p-0">{route.history.map(entry => <HistoryLine key={entry.id} entry={entry} />)}</ul>}
      </section>
    </div>
  )
}
