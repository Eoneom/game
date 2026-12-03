/**
 * A settlement's militia (slice 070 §1): a civil defense derived from the city's development (034 building points), a
 * flat one for a permanent outpost, none for a temporary camp. It never moves, costs nothing and regrows linearly
 * after losses. Relative imports only: read by the web.
 */
import {
  MILITIA_MIN,
  MILITIA_OUTPOST,
  MILITIA_POINTS_PER_UNIT,
  MILITIA_RECOVERY_MS,
} from '../occupation/constant'

/** What is stored on `city` / `outpost`: the count after the last battle and when; `updated_at` null = never hit, full. */
export interface MilitiaState {
  count: number
  updated_at: number | null
}

/** What a read sends: the current count, the full value, and when the militia is full again (`null` when it is). */
export interface MilitiaView {
  current: number
  full: number
  full_at: number | null
}

/** Full militia of a city from its building points: `max(10, floor(points / 50))`. */
export const cityFullMilitia = (building_points: number): number =>
  Math.max(MILITIA_MIN, Math.floor(Math.max(0, building_points) / MILITIA_POINTS_PER_UNIT))

/** Full militia of a settlement; a temporary camp has none. */
export const fullMilitia = (place: { kind: 'city', building_points: number } | { kind: 'outpost', permanent: boolean }): number => {
  if (place.kind === 'city') {
    return cityFullMilitia(place.building_points)
  }
  return place.permanent ? MILITIA_OUTPOST : 0
}

/**
 * Current militia: `min(full, count + full × elapsed / recovery)`, whole units. `recovery_ms` is the scaled
 * `MILITIA_RECOVERY_MS` (game time).
 */
export const currentMilitia = ({
  state,
  full,
  at,
  recovery_ms = MILITIA_RECOVERY_MS,
}: {
  state: MilitiaState
  full: number
  at: number
  recovery_ms?: number
}): number => {
  if (full <= 0) {
    return 0
  }
  if (state.updated_at === null) {
    return full
  }
  const elapsed = Math.max(0, at - state.updated_at)
  const regrown = full * elapsed / Math.max(1, recovery_ms)
  return Math.min(full, Math.floor(Math.max(0, state.count) + regrown + 1e-9))
}

/** The read view of a militia: current, full and the time it is full again. */
export const militiaView = ({
  state,
  full,
  at,
  recovery_ms = MILITIA_RECOVERY_MS,
}: {
  state: MilitiaState
  full: number
  at: number
  recovery_ms?: number
}): MilitiaView => {
  const current = currentMilitia({
    state,
    full,
    at,
    recovery_ms,
  })
  if (current >= full || state.updated_at === null) {
    return {
      current,
      full,
      full_at: null,
    }
  }
  const missing_from_stored = Math.max(0, full - Math.max(0, state.count))
  return {
    current,
    full,
    full_at: Math.ceil(state.updated_at + missing_from_stored / full * recovery_ms),
  }
}
