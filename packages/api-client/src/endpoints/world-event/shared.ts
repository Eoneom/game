import type {
  ClearingLaunchView,
  ClearingOptionsView,
  HordeDetailView,
  WorldEventListView,
  WorldEventView,
} from '@server-core/world-event/view'
import { GenericResponse } from '../../response'

/** The world event read models live in the server core (slice 073). */
export type {
  ClearingRefusal,
  ClearingTarget,
  WorldEventClearingView,
  WorldEventView,
  WorldEventViewStatus,
} from '@server-core/world-event/view'

export type WorldEventListDataResponse = WorldEventListView

export type WorldEventListResponse = GenericResponse<WorldEventListDataResponse>

export type WorldEventGetResponse = GenericResponse<WorldEventView>

export type HordeDetailDataResponse = HordeDetailView

export type HordeDetailResponse = GenericResponse<HordeDetailDataResponse>

/** Slice 076: the targets of an Ensemencement from one city. */
export type ClearingOptionsResponse = GenericResponse<ClearingOptionsView>

export type ClearingLaunchRequest = { city_id: string; target: { kind: 'city' | 'outpost'; id: string } }

export type ClearingLaunchResponse = GenericResponse<ClearingLaunchView>
