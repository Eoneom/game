import type { TroopMovementEstimateDataResponse } from '@eoneom/api-client'

import { formatCoordinates } from '#helpers/coordinates'

const MINUTE_MS = 60_000

/** « 14:05 », local time. */
const clock = (at: number): string => {
  const date = new Date(at)
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
}

export const INTERCEPT_TOO_SLOW = 'Interception impossible : trop lent'

/** « Rencontre en (x, y) à 14:05 — vos troupes y seront à 13:58 (attente 7 min) » (slice 068 §15). */
export const interceptionLine = (interception: NonNullable<TroopMovementEstimateDataResponse['interception']>): string =>
  `Rencontre en ${formatCoordinates(interception.coordinates)} à ${clock(interception.meet_at)} — vos troupes y seront à ${clock(interception.arrive_at)} (attente ${Math.max(1, Math.round(interception.wait_ms / MINUTE_MS))} min)`
