import type { ObjectiveOverviewView } from '@server-core/objective/view'
import { GenericResponse } from '../../response'

/** `GET /objective` (slice 052): evaluates first, then the whole panel. */
export type ObjectiveOverviewDataResponse = ObjectiveOverviewView

export type ObjectiveOverviewResponse = GenericResponse<ObjectiveOverviewDataResponse>
