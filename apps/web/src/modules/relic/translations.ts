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

/** Game seconds of content (cooldowns, durations) as « 2 h 00 »; scaled values come from the server in ms. */
export const formatRelicSeconds = (seconds: number): string => formatCompactDuration(seconds)

/** « Recharge : 18 h 12 » */
export const formatRemaining = (until: number, now: number): string => formatCompactDuration((until - now) / 1000)
