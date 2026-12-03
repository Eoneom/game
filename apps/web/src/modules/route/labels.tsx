import React from 'react'
import { ROUTE_RESOURCES, type RouteCargo, type RouteEndpointItem, type RouteRule } from '@eoneom/api-client'

import { PlayerLink } from '#player/link'
import { formatAmount } from '#ui/resource/format'
import { ResourceAmount } from '#ui/resource/resource-amount'
import { CoordinatesLink } from '#ui/coordinates-link'
import { formatRule } from '#route/format'

/** Links inside a clickable route row must not also open the route. */
const stop = (event: React.MouseEvent) => event.stopPropagation()

/** « Alpha (3, 4) », « Avant-poste (5, 6) », « [TAG] Joueur · Bastion (7, 8) » with links, or « Lieu disparu ». */
export const RouteEndpointLabel: React.FC<{ endpoint: RouteEndpointItem }> = ({ endpoint }) => {
  if (!endpoint.label || !endpoint.coordinates) return <>Lieu disparu</>
  return (
    <>
      {endpoint.owner
        ? <><PlayerLink id={endpoint.owner.player_id} name={endpoint.owner.name} alliance_tag={endpoint.owner.tag} onClick={stop} /> · </>
        : null}
      {endpoint.label} <CoordinatesLink coordinates={endpoint.coordinates} />
    </>
  )
}

/** Cargo of one trip with its reserves: « [icon] 10 000 plastique (réserve 2 000) »; « — » when nothing. */
export const RouteCargoList: React.FC<{ cargo: RouteCargo }> = ({ cargo }) => {
  const loaded = ROUTE_RESOURCES.filter(resource => cargo[resource].amount > 0)
  if (!loaded.length) return <span className="text-label">—</span>
  return (
    <span className="inline-flex flex-wrap items-center gap-x-3 gap-y-0.5 align-middle">
      {loaded.map((resource, index) => {
        const { amount, reserve } = cargo[resource]
        return (
          <React.Fragment key={resource}>
            {index > 0 ? <><span className="sr-only">,</span>{' '}</> : null}
            <span>
              <ResourceAmount resource={resource} amount={amount} />
              {reserve > 0 ? <span className="text-label"> (réserve {formatAmount(reserve)})</span> : null}
            </span>
          </React.Fragment>
        )
      })}
    </span>
  )
}

/** The departure rule; a threshold shows its resource amount. */
export const RouteRuleLabel: React.FC<{ rule: RouteRule }> = ({ rule }) => {
  if (rule.kind !== 'destination_below') return <>{formatRule(rule)}</>
  return <>Destination &lt; <ResourceAmount resource={rule.resource} amount={rule.amount} /></>
}
