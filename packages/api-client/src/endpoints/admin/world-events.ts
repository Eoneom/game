import type {
  AdminHordePreviewView,
  AdminWorldEvent,
  AdminWorldEventsView,
} from '@server-core/world-event/admin-view'
import { GenericResponse } from '../../response'
import { Coordinates } from '../shared/coordinates'

/** The world event admin read models live in the server core (slice 073). */
export type { AdminWorldEvent } from '@server-core/world-event/admin-view'

export type AdminWorldEventsDataResponse = AdminWorldEventsView

export type AdminWorldEventsResponse = GenericResponse<AdminWorldEventsDataResponse>

export interface AdminWorldEventCreateRequest {
  code: string
  starts_at?: number
  duration_minutes?: number
  announce_lead_minutes?: number
  region?: { center: Coordinates; radius: number }
  point?: Coordinates
  params?: { difficulty?: number; resource?: string; story_code?: string }
  /** Storm or mist track (slice 071): heading in degrees (0° north, 90° east), speed in cells per game hour (0 = static). The region centre is the heart of the track. */
  drift?: { heading?: number; speed?: number }
  force?: boolean
}

export type AdminWorldEventResponse = GenericResponse<{ event: AdminWorldEvent }>

export type AdminHordePreviewDataResponse = AdminHordePreviewView

export type AdminHordePreviewResponse = GenericResponse<AdminHordePreviewDataResponse>

export type AdminWorldEventSchedulerResponse = GenericResponse<{ enabled: boolean }>
