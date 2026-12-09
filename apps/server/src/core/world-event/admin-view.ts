/** What the world event admin reads send (slice 053). Relative imports only: re-exported by the API client (slice 073). */
import type { Coordinates } from '../world/value/coordinates'
import type {
  WorldEventCode,
  WorldEventKind,
  WorldEventSource,
  WorldEventStatus,
} from './constant/code'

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
  /** Storm and mist (slice 076): every Trouée with its launcher, target, cost and times. */
  clearings: {
    id: string
    player_id: string
    player_name: string
    target_kind: 'city' | 'outpost'
    target_id: string
    center: Coordinates
    radius: number
    cost: { plastic: number; mushroom: number; plasma: number }
    starts_at: number
    ends_at: number
    refunded_at: number | null
  }[]
}

/** `GET /admin/world-event`: every event and the scheduler state. */
export interface AdminWorldEventsView {
  events: AdminWorldEvent[]
  scheduler: {
    enabled: boolean
    anchor_at: number
    /** Next planned start per scheduled code (`null` when none is planned). */
    next: Record<string, number | null>
  }
}

/** `GET /admin/world-event/horde-preview`: the power a horde would send to each city. */
export interface AdminHordePreviewView {
  difficulty: number
  total_power: number
  cities: { city_id: string; name: string; player_name: string; coordinates: Coordinates; city_power: number; horde_power: number }[]
}
