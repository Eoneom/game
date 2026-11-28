import { GenericResponse } from '../../response'
import { Resource } from '../shared/resource'
import { ObjectiveView } from './shared'

export interface ObjectiveClaimRequest {
  objective_id: string
  /** City credited with the reward (no warehouse cap). */
  city_id: string
}

export type ObjectiveClaimResponse = GenericResponse<{ objective: ObjectiveView, credited: Resource }>

/** Claims every completed task and world event reward (never Guide steps nor story quests). */
export interface ObjectiveClaimAllRequest {
  city_id: string
}

export type ObjectiveClaimAllResponse = GenericResponse<{ claimed: number, credited: Resource }>

export interface ObjectiveSkipRequest {
  objective_id: string
}

export type ObjectiveSkipResponse = GenericResponse<{ objective: ObjectiveView }>

export interface ObjectiveRerollRequest {
  objective_id: string
}

export type ObjectiveRerollResponse = GenericResponse<{ removed_id: string, task: ObjectiveView }>
