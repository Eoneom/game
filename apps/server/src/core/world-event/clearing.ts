import {
  CLEARING_COST_DISCOUNT,
  CLEARING_COST_DISCOUNT_LEVEL,
  CLEARING_COST_HOURS,
  CLEARING_MIN_COST,
  CLEARING_MIST_COST_FACTOR,
  CLEARING_RADIUS_BY_LEVEL,
} from '#core/world-event/constant/rules'
import type { SeedableWorldEventCode } from '#core/world-event/constant/code'
import type { CoverWindow } from '#core/world-event/drift'
import type { ClearingCost } from '#core/world-event/type'

/**
 * Ensemencement and Trouée rules (slice 076 §5), pure. The app command and the options query read the world and call
 * these.
 */

/** The Trouée radius of a Météorologie level: 0 below level 1 (locked), 1 at level 1, 2 from level 2. */
export const clearingRadius = (meteorology_level: number): number => {
  const index = Math.max(0, Math.min(Math.floor(meteorology_level), CLEARING_RADIUS_BY_LEVEL.length - 1))
  return CLEARING_RADIUS_BY_LEVEL[index]
}

/**
 * The cost of an Ensemencement (§5.3): one game hour of the target's base production of plastic, mushroom and plasma
 * (world events ignored), half for a mist, × 0.75 from Météorologie 3, rounded up, never under the minima. No water.
 */
export const clearingCost = ({
  hourly,
  code,
  meteorology_level,
}: {
  /** The target's base production per game hour. */
  hourly: { plastic: number, mushroom: number, plasma: number }
  code: SeedableWorldEventCode
  meteorology_level: number
}): ClearingCost => {
  const factor = CLEARING_COST_HOURS
    * (code === 'mist' ? CLEARING_MIST_COST_FACTOR : 1)
    * (meteorology_level >= CLEARING_COST_DISCOUNT_LEVEL ? CLEARING_COST_DISCOUNT : 1)
  const cost = (resource: keyof ClearingCost) => Math.max(CLEARING_MIN_COST[resource], Math.ceil(factor * Math.max(0, hourly[resource])))
  return {
    plastic: cost('plastic'),
    mushroom: cost('mushroom'),
    plasma: cost('plasma'),
  }
}

/**
 * Whether the cloud covers the target's Seat now or will within `lead_ms` (§5.2 check 6): its cover window exists, has
 * not ended and starts at most `lead_ms` from now.
 */
export const isCoveredSoon = (window: CoverWindow | null, now: number, lead_ms: number): window is CoverWindow => window !== null
  && window.to > now
  && window.from - now <= lead_ms

/** `min(window.to, now + max duration, event end)` (§5.2): the Trouée closes when the cloud has left the target. */
export const clearingEndsAt = ({
  window,
  now,
  max_duration_ms,
  event_ends_at,
}: {
  window: CoverWindow
  now: number
  max_duration_ms: number
  event_ends_at: number
}): number => Math.min(window.to, now + max_duration_ms, event_ends_at)
