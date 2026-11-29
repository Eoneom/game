import type { SystemTickCategory } from '#core/player/system/tick-category'

export type SystemPlayerTickAttempt = {
  category: SystemTickCategory
  result: 'skipped' | 'success'
  /** Goal the step served (slice 058). */
  goal?: string
  /** Why a skipped attempt failed (domain error code or planner reason). */
  reason?: string
}
