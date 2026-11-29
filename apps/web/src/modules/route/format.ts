import {
  ROUTE_RESOURCES,
  resource_transport_weight,
  type RouteAmounts,
  type RouteCargo,
  type RouteEndpointItem,
  type RouteItem,
  type RoutePauseReason,
  type RouteResource,
  type RouteRule,
  type RouteSkipReason,
  type RouteTripOutcome,
} from '@eoneom/api-client'

import { formatCompactDuration, formatCoordinates } from '#helpers/transform'

export const RouteResourceLabels: Record<RouteResource, string> = {
  plastic: 'plastique',
  mushroom: 'champignon',
  plasma: 'plasma',
  water: 'eau pure',
}

/** Why a route is paused (§3–§5). */
export const RoutePauseReasonLabels: Record<RoutePauseReason, string> = {
  player: 'En pause',
  convoy_lost: 'Convoi perdu',
  no_carriers: 'Plus de transporteurs',
  destination_lost: 'Destination perdue',
  not_ally: 'Plus allié',
  refused: 'Refusée par le destinataire',
}

/** Why a departure was skipped (§2). */
export const RouteSkipReasonLabels: Record<RouteSkipReason, string> = {
  carriers_away: 'Transporteurs absents',
  no_slot: 'Aucune place de mouvement',
  nothing_to_carry: 'Rien à transporter',
  reserve_reached: 'Réserve atteinte',
}

export const RouteTripOutcomeLabels: Record<RouteTripOutcome, string> = {
  delivered: 'Livré',
  refused: 'Refusé par le destinataire',
  not_ally: 'Plus allié : retour avec la cargaison',
  destination_lost: 'Destination perdue : retour avec la cargaison',
}

const HOUR_MS = 3_600_000
const MINUTE_MS = 60_000

/** « 6 h », « 1 h 30 », « 45 min », « 2 j ». */
export const formatInterval = (ms: number): string => {
  const days = ms / (24 * HOUR_MS)
  if (Number.isInteger(days)) return `${days} j`
  const hours = Math.floor(ms / HOUR_MS)
  const minutes = Math.round((ms % HOUR_MS) / MINUTE_MS)
  if (hours === 0) return `${minutes} min`
  return minutes === 0 ? `${hours} h` : `${hours} h ${String(minutes).padStart(2, '0')}`
}

/** « Toutes les 6 h », « Départ ≥ 80 % plein », « Destination < 5 000 champignon ». */
export const formatRule = (rule: RouteRule): string => {
  switch (rule.kind) {
    case 'interval':
      return `Toutes les ${formatInterval(rule.every_ms)}`
    case 'origin_fill':
      return `Départ ≥ ${rule.percent} % plein`
    case 'destination_below':
      return `Destination < ${rule.amount.toLocaleString('fr-FR')} ${RouteResourceLabels[rule.resource]}`
  }
}

/** « 10 000 plastique · 500 eau pure »; « — » when nothing. */
export const formatAmounts = (amounts: RouteAmounts): string => {
  const parts = ROUTE_RESOURCES
    .filter(resource => amounts[resource] > 0)
    .map(resource => `${amounts[resource].toLocaleString('fr-FR')} ${RouteResourceLabels[resource]}`)
  return parts.length ? parts.join(' · ') : '—'
}

/** Cargo of one trip with its reserves: « 10 000 plastique (réserve 2 000) ». */
export const formatCargo = (cargo: RouteCargo): string => {
  const parts = ROUTE_RESOURCES
    .filter(resource => cargo[resource].amount > 0)
    .map(resource => {
      const { amount, reserve } = cargo[resource]
      const base = `${amount.toLocaleString('fr-FR')} ${RouteResourceLabels[resource]}`
      return reserve > 0 ? `${base} (réserve ${reserve.toLocaleString('fr-FR')})` : base
    })
  return parts.length ? parts.join(' · ') : '—'
}

/** Transport load of amounts (weights of 010: plastic 1, mushroom 1, plasma 100, water 2). */
export const loadOf = (amounts: RouteAmounts): number => ROUTE_RESOURCES
  .reduce((total, resource) => total + amounts[resource] * resource_transport_weight[resource], 0)

/** Trips per day of an interval rule, one decimal. */
export const tripsPerDay = (every_ms: number): number => Math.round((24 * HOUR_MS / every_ms) * 10) / 10

/** « Alpha (3.4) », « Avant-poste (5.6) », « [TAG] Joueur · Bastion (7.8) », « Lieu disparu ». */
export const formatEndpoint = (endpoint: RouteEndpointItem): string => {
  if (!endpoint.label || !endpoint.coordinates) return 'Lieu disparu'
  const place = `${endpoint.label} (${formatCoordinates(endpoint.coordinates)})`
  if (!endpoint.owner) return place
  const tag = endpoint.owner.tag ? `[${endpoint.owner.tag}] ` : ''
  return `${tag}${endpoint.owner.name} · ${place}`
}

/** State column: the pause reason, « En route », the next interval departure, or the threshold to wait for. */
export const formatRouteStatus = (route: RouteItem, now: number): string => {
  if (route.state === 'paused') return route.pause_reason ? RoutePauseReasonLabels[route.pause_reason] : 'En pause'
  if (route.on_trip) return 'Convoi en route'
  const skip = route.history[0]?.kind === 'skip' ? route.history[0] : null
  if (route.rule.kind === 'interval' && route.next_departure_at !== null) {
    const seconds = Math.ceil((route.next_departure_at - now) / 1000)
    const next = seconds > 0 ? `Départ dans ${formatCompactDuration(seconds)}` : 'Départ au prochain contrôle'
    return skip ? `${next} · ${RouteSkipReasonLabels[skip.reason]}` : next
  }
  return skip ? RouteSkipReasonLabels[skip.reason] : 'En attente du seuil'
}

/** Interval inputs (hours and minutes) to milliseconds of game time. */
export const intervalMs = ({ hours, minutes }: { hours: number; minutes: number }): number =>
  Math.round(hours) * HOUR_MS + Math.round(minutes) * MINUTE_MS

export const intervalParts = (every_ms: number): { hours: number; minutes: number } => ({
  hours: Math.floor(every_ms / HOUR_MS),
  minutes: Math.round((every_ms % HOUR_MS) / MINUTE_MS),
})
