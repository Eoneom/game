import React from 'react'
import classNames from 'classnames'
import type { RouteItem } from '@eoneom/api-client'

import { RouteActions } from '#route/details'
import { formatRouteStatus } from '#route/format'
import { RouteCargoList, RouteEndpointLabel, RouteRuleLabel } from '#route/labels'
import { formatInteger } from '#helpers/number'

const headerClass = 'px-2 py-1 font-normal'
const cellClass = 'px-2 py-1.5 align-middle'

interface Props {
  routes: readonly RouteItem[]
  now: number
  selectedId?: string
  onSelect: (routeId: string) => void
  onEdit: (routeId: string) => void
}

/** « Routes » tab (slice 061 §7): one row per route; a row opens it in the detail panel. */
export const RouteTable: React.FC<Props> = ({ routes, now, selectedId, onSelect, onEdit }) => (
  <table className="w-full border-collapse text-meta">
    <thead>
      <tr className="text-left text-caption uppercase tracking-wider text-label">
        <th scope="col" className={headerClass}>Route</th>
        <th scope="col" className={headerClass}>Chargement</th>
        <th scope="col" className={headerClass}>Transporteurs</th>
        <th scope="col" className={headerClass}>Départ</th>
        <th scope="col" className={headerClass}>État</th>
        <th scope="col" className={headerClass}><span className="sr-only">Actions</span></th>
      </tr>
    </thead>
    <tbody>
      {routes.map(route => {
        const selected = route.id === selectedId
        const units = route.carriers.reduce((total, carrier) => total + carrier.count, 0)
        return (
          <tr
            key={route.id}
            tabIndex={0}
            aria-current={selected ? true : undefined}
            onClick={() => onSelect(route.id)}
            onKeyDown={event => {
              if (event.key === 'Enter' && event.target === event.currentTarget) {
                event.preventDefault()
                onSelect(route.id)
              }
            }}
            className={classNames(
              'cursor-pointer border-t border-rust/30 transition hover:bg-chrome/60 focus-visible:bg-chrome/80 focus-visible:-outline-offset-2',
              selected ? 'bg-chrome text-amber' : 'text-amber-dim'
            )}
          >
            <td className={classNames(cellClass, 'text-body')}>
              <span aria-hidden className="mr-1.5 text-label">⟳</span>
              {route.name}
              <span className="block text-caption text-label"><RouteEndpointLabel endpoint={route.origin} /> → <RouteEndpointLabel endpoint={route.destination} /></span>
            </td>
            <td className={cellClass}><RouteCargoList cargo={route.cargo} /></td>
            <td className={classNames(cellClass, 'tabular-nums')}>{units} · {formatInteger(route.capacity)}</td>
            <td className={cellClass}><RouteRuleLabel rule={route.rule} /></td>
            <td className={classNames(cellClass, route.state === 'paused' && 'text-danger')}>{formatRouteStatus(route, now)}</td>
            <td className={cellClass}><RouteActions route={route} compact onEdit={() => onEdit(route.id)} /></td>
          </tr>
        )
      })}
    </tbody>
  </table>
)
