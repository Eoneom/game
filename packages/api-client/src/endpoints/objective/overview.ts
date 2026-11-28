import { GenericResponse } from '../../response'
import {
  GuideStepCode,
  ObjectiveView
} from './shared'

/** `GET /objective` (slice 052): evaluates first, then the whole panel. */
export interface ObjectiveOverviewDataResponse {
  guide: {
    current: ObjectiveView | null
    /** Closed steps shown in « Étapes terminées » (steps skipped because their feature has not shipped are left out). */
    done: number
    total: number
    finished: boolean
    /** The closed steps counted by `done`, in line order. */
    closed: { code: GuideStepCode, status: 'claimed' | 'skipped' }[]
  }
  daily: { period_end: number, reroll_available: boolean, tasks: ObjectiveView[] }
  weekly: { period_end: number, tasks: ObjectiveView[] }
  /** Active and completed, then the last 20 claimed. */
  story: ObjectiveView[]
  /** Completed `reward` rows (slice 053). */
  rewards: ObjectiveView[]
  /** Left column badge. */
  claimable_count: number
}

export type ObjectiveOverviewResponse = GenericResponse<ObjectiveOverviewDataResponse>
