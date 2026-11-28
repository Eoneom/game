import {
  RELIC_THEFT_BASE,
  RELIC_THEFT_CARRIER_BONUS,
  RELIC_THEFT_MAX,
  RELIC_THEFT_MIN,
  RELIC_THEFT_PER_RELIQUARY_LEVEL,
} from '#core/relic/constant/rules'
import type { Coordinates } from '#core/world/value/coordinates'

/** Theft chance of one copy when its city is captured (slice 050 « Theft on capture »). */
export const theftChance = ({
  reliquary_level,
  attacker_has_carrier,
  delta,
}: {
  reliquary_level: number
  attacker_has_carrier: boolean
  /** Σ `theft_chance_delta` of the defender's awake copies held in the city. */
  delta: number
}): number => {
  const raw = RELIC_THEFT_BASE
    - RELIC_THEFT_PER_RELIQUARY_LEVEL * reliquary_level
    + (attacker_has_carrier ? RELIC_THEFT_CARRIER_BONUS : 0)
    + delta
  const clamped = Math.min(RELIC_THEFT_MAX, Math.max(RELIC_THEFT_MIN, raw))
  return Math.round(clamped * 10_000) / 10_000
}

interface RefugeCandidate {
  city_id: string
  coordinates: Coordinates
  reliquary_level: number
  /** City creation order (oldest first when everything else ties). */
  order: number
}

const manhattan = (a: Coordinates, b: Coordinates) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y)

/** Evacuation target: the highest Reliquaire, then the nearest to the lost city, then the oldest. */
export const pickEvacuationCity = (candidates: RefugeCandidate[], from: Coordinates): RefugeCandidate | null => [ ...candidates ]
  .sort((a, b) => b.reliquary_level - a.reliquary_level
    || manhattan(a.coordinates, from) - manhattan(b.coordinates, from)
    || a.order - b.order)[0] ?? null

/** Nearest city to a point (dig placement, transfer fallback); ties: the oldest. */
export const pickNearestCity = <T extends { coordinates: Coordinates, order: number }>(candidates: T[], to: Coordinates): T | null => [ ...candidates ]
  .sort((a, b) => manhattan(a.coordinates, to) - manhattan(b.coordinates, to) || a.order - b.order)[0] ?? null
