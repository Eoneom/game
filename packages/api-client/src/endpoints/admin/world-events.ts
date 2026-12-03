import type {
  WorldEventCode,
  WorldEventKind,
  WorldEventSource,
  WorldEventStatus,
} from '@server-core/world-event/constant/code'
import { GenericResponse } from '../../response'
import { Coordinates } from '../shared/coordinates'

/** One world event as operators see it (slice 053), `scheduled` included, with params, state and counts. */
export interface AdminWorldEvent {
  id: string
  kind: WorldEventKind
  code: WorldEventCode
  status: WorldEventStatus
  source: WorldEventSource
  announce_at: number
  starts_at: number
  ends_at: number
  finished_at: number | null
  region: { center: Coordinates; radius: number } | null
  point: Coordinates | null
  params: Record<string, unknown>
  state: Record<string, unknown>
  participant_count: number
  pending_movement_count: number
  /** Horde: server ratio so far. */
  destroyed_ratio: number | null
}

export interface AdminWorldEventsDataResponse {
  events: AdminWorldEvent[]
  scheduler: {
    enabled: boolean
    anchor_at: number
    /** Next planned start per scheduled code (`null` when none is planned). */
    next: Record<string, number | null>
  }
}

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

export interface AdminHordePreviewDataResponse {
  difficulty: number
  total_power: number
  cities: { city_id: string; name: string; player_name: string; coordinates: Coordinates; city_power: number; horde_power: number }[]
}

export type AdminHordePreviewResponse = GenericResponse<AdminHordePreviewDataResponse>

export type AdminWorldEventSchedulerResponse = GenericResponse<{ enabled: boolean }>
