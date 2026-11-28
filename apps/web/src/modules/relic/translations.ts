import type { Resource, RelicAcquiredVia, RelicPowerView } from '@eoneom/api-client'

import { formatCompactDuration } from '#helpers/transform'

/** French labels of slice 050. */
export const RelicPowerKindLabels: Record<RelicPowerView['kind'], string> = {
  passive: 'Passif',
  active: 'Actif',
  world: 'Effet',
}

/** « ??? » lines of an unrevealed power. */
export const RelicUnknownPowerLabels: Record<RelicPowerView['kind'], string> = {
  passive: 'Pouvoir passif inconnu',
  active: 'Pouvoir actif inconnu',
  world: 'Effet inconnu',
}

export const RelicAcquiredViaLabels: Record<RelicAcquiredVia, string> = {
  rebuild: 'par reconstitution',
  excavation: 'par fouille',
  theft: 'par vol',
  admin: 'par décision des opérateurs',
}

const RESOURCE_NAMES: Record<keyof Resource, string> = {
  plastic: 'plastique',
  mushroom: 'champignons',
  plasma: 'plasma',
  water: 'eau',
}

/** « 5 000 plasma · 500 eau » */
export const formatRelicCost = (cost: Partial<Resource>): string => (Object.keys(RESOURCE_NAMES) as (keyof Resource)[])
  .filter(resource => (cost[resource] ?? 0) > 0)
  .map(resource => `${(cost[resource] ?? 0).toLocaleString('fr-FR')} ${RESOURCE_NAMES[resource]}`)
  .join(' · ')

/** Game seconds of content (cooldowns, durations) as « 2 h 00 »; scaled values come from the server in ms. */
export const formatRelicSeconds = (seconds: number): string => formatCompactDuration(seconds)

/** « Recharge : 18 h 12 » */
export const formatRemaining = (until: number, now: number): string => formatCompactDuration((until - now) / 1000)
