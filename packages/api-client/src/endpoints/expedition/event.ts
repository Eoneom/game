import { GenericResponse } from '../../response'
import { ExpeditionEventView } from './shared'

export interface ExpeditionEventListDataResponse {
  /** The viewer's pending site events, soonest timeout first. */
  events: ExpeditionEventView[]
}

export type ExpeditionEventListResponse = GenericResponse<ExpeditionEventListDataResponse>

export type ExpeditionEventGetResponse = GenericResponse<ExpeditionEventView>

export interface ExpeditionEventChooseRequest {
  site_event_id: string
  choice_id: string
}

export type ExpeditionEventChooseResponse = GenericResponse<ExpeditionEventView>
