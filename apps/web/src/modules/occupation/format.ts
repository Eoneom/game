import type {
  OccupationAlert,
  OccupationEndReason,
  OccupationEventSummary,
  OccupationPolicy,
  OccupationView,
} from '@eoneom/api-client'

import { formatCoordinates } from '#helpers/coordinates'
import { formatCompactDuration } from '#helpers/transform'

/** « Légère », « Normale », « Lourde » (slice 070 §4.1). */
export const OCCUPATION_POLICY_LABELS: Record<OccupationPolicy, string> = {
  light: 'Légère',
  normal: 'Normale',
  heavy: 'Lourde',
}

export const OCCUPATION_POLICY_HINTS: Record<OccupationPolicy, string> = {
  light: '15 % de la production, résistance +1/h',
  normal: '25 % de la production, résistance +2/h',
  heavy: '40 % de la production, résistance +4/h',
}

/** Why an occupation ended (§6). */
export const OCCUPATION_END_LABELS: Record<OccupationEndReason, string> = {
  revolt: 'Révolte victorieuse',
  liberated: 'Libération',
  abandoned: 'Garnison sans unité de combat',
  withdrawn: 'Occupation levée',
  garrison_destroyed: 'Garnison détruite',
  replaced: 'Prise par une autre faction',
}

/** « Rivebrune » or « Avant-poste (12, 4) ». */
export const placeLabel = (place: { location: { kind: 'city' | 'outpost', name: string | null }, coordinates: { x: number, y: number } }): string =>
  place.location.name ?? `${place.location.kind === 'city' ? 'Ville' : 'Avant-poste'} ${formatCoordinates(place.coordinates)}`

/** « +2,5/h », « −1/h », « stable ». */
export const formatTrend = (per_hour: number): string => {
  if (Math.abs(per_hour) < 0.05) return 'stable'
  const value = Math.abs(per_hour).toLocaleString('fr-FR', { maximumFractionDigits: 1 })
  return `${per_hour > 0 ? '+' : '−'}${value}/h`
}

/** Whole percent of a ratio: « 120 % ». */
export const formatCoverage = (coverage: number): string => `${Math.round(coverage * 100)} %`

/** Hours until the resistance reaches 100 at the current trend, `null` when it does not rise. */
export const hoursToRevolt = (view: Pick<OccupationView, 'resistance' | 'growth_per_hour'>): number | null =>
  view.growth_per_hour > 0 ? Math.max(0, (100 - view.resistance) / view.growth_per_hour) : null

/** « dans 3 h 20 » for a time left in ms. */
export const formatIn = (ms: number): string => `dans ${formatCompactDuration(Math.max(0, Math.ceil(ms / 1000)))}`

/** Radio lines of slice 070 §9. */
export const startedRadioText = (summary: OccupationEventSummary, viewer_id: string | null, occupier_name: string | null): string =>
  summary.owner_player_id === viewer_id
    ? `${placeLabel(summary)} est occupée${occupier_name ? ` par ${occupier_name}` : ''}`
    : summary.occupier_player_id === viewer_id
      ? `Occupation de ${placeLabel(summary)} : la garnison est en place`
      : `${placeLabel(summary)} est occupée${occupier_name ? ` par ${occupier_name}` : ''}`

export const ALERT_TEXTS: Record<OccupationAlert, (place: string) => string> = {
  resistance_high: place => `${place} : la résistance atteint 75`,
  coverage_low: place => `${place} : la garnison ne suffit plus à tenir la population`,
  revolt: place => `${place} : révolte en cours`,
  liberation: place => `${place} : une armée de libération attaque la garnison`,
  tribute_full: place => `${place} : le tribut est plein, rapatriez-le`,
  troops_waiting: place => `${place} : vos troupes attendent aux portes du lieu occupé`,
}

export const endedRadioText = (summary: OccupationEventSummary, reason: OccupationEndReason): string =>
  `Fin de l'occupation de ${placeLabel(summary)} : ${OCCUPATION_END_LABELS[reason].toLowerCase()}`

/** « En répit jusqu'à 14:05 » (§7): no occupation for 24 h after one ended; raids stay allowed. */
export const immunityText = (until: number): string => {
  const d = new Date(until)
  return `En répit jusqu'à ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

/** « Avant-poste (12, 4) »: a permanent outpost in a destination select (text only). */
export const outpostLabel = (coordinates: { x: number, y: number }): string => `Avant-poste ${formatCoordinates(coordinates)}`
