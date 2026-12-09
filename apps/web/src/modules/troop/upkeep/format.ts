import {
  fieldRationsDivisor,
  rationingDivisor,
  refectoryDivisor,
  upkeepReduction,
  type UpkeepStatus,
  type UpkeepView,
} from '@eoneom/api-client'

import { formatCompact, formatInteger } from '#helpers/number'

/** « 44 % »: a reduction as a whole percentage. */
const percent = (reduction: number): string => `${Math.round(reduction * 100)} %`

/** « −44 % (niv. 10) → −47 % (niv. 11) »: the reduction now and at the next level (slice 077 §9). */
const reductionStep = (divisor: (level: number) => number, level: number): string =>
  `${level > 0 ? `−${percent(upkeepReduction(divisor(level)))} (niv. ${level})` : 'aucune'} → −${percent(upkeepReduction(divisor(level + 1)))} (niv. ${level + 1})`

/** The Réfectoire details line. */
export const refectoryEffectLine = (level: number): string =>
  `Entretien des troupes en ville ici : ${reductionStep(refectoryDivisor, level)}`

/** The Rationnement details line. */
export const rationingEffectLine = (level: number): string =>
  `Entretien de toutes les troupes : ${reductionStep(rationingDivisor, level)}`

/** The Vivres de campagne details line. */
export const fieldRationsEffectLine = (level: number): string =>
  `Entretien des troupes en campagne : ${reductionStep(fieldRationsDivisor, level)}`

/** « −41 k/h »: an upkeep per game hour, compact. */
export const formatUpkeepRate = (perHour: number): string => `−${formatCompact(Math.round(perHour))}/h`

/** « 2 500 »: an exact upkeep, grouped. */
export const formatUpkeepExact = (perHour: number): string => formatInteger(Math.round(perHour))

/** « 44 % de la production de champignons de vos villes », or the « no production » case. */
export const formatUpkeepShare = (share: number | null): string =>
  share === null ? 'vos villes ne produisent pas de champignons' : `${percent(share)} de la production de champignons de vos villes`

/** The HUD badge (slice 077 §9), only in `deficit`, `shortage` and `desertion`. */
export const upkeepBadgeLabel = (view: Pick<UpkeepView, 'status' | 'reserves_hours'>): string | null => {
  switch (view.status) {
  case 'deficit':
    return view.reserves_hours === null ? 'Réserves' : `Réserves ${Math.max(0, Math.floor(view.reserves_hours))} h`
  case 'shortage':
    return 'Pénurie'
  case 'desertion':
    return 'Désertions'
  default:
    return null
  }
}

/** The status line of the « Entretien de l'armée » card (§3.1). */
export const upkeepStatusLabel: Record<UpkeepStatus, string> = {
  free: 'Période de grâce : l\'entretien n\'est pas encore prélevé.',
  fed: 'Troupes nourries : la production couvre l\'entretien.',
  deficit: 'Déficit : l\'entretien puise dans les réserves.',
  shortage: 'Pénurie : l\'entretien n\'est plus payé.',
  desertion: 'Désertions : faute de vivres, des unités quittent vos rangs.',
}
