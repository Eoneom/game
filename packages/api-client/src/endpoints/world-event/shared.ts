import type {
  HordeDetailView,
  WorldEventListView,
  WorldEventView,
} from '@server-core/world-event/view'
import { GenericResponse } from '../../response'

/** The world event read models live in the server core (slice 073). */
export type {
  WorldEventView,
  WorldEventViewStatus,
} from '@server-core/world-event/view'

export type WorldEventListDataResponse = WorldEventListView

export type WorldEventListResponse = GenericResponse<WorldEventListDataResponse>

export type WorldEventGetResponse = GenericResponse<WorldEventView>

export type HordeDetailDataResponse = HordeDetailView

export type HordeDetailResponse = GenericResponse<HordeDetailDataResponse>
