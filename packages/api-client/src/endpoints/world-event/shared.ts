import type { ExchangeResource } from '@server-core/exchange/value/resource'
import type {
  WorldEventCode,
  WorldEventKind,
} from '@server-core/world-event/constant/code'
import { GenericResponse } from '../../response'
import { Coordinates } from '../shared/coordinates'
import { Resource } from '../shared/resource'

/** `scheduled` never leaves the server (slice 053). */
export type WorldEventViewStatus = 'announced' | 'active' | 'finished' | 'cancelled'

/** One world event as players see it (slice 053). Times in ms. */
export interface WorldEventView {
  id: string
  kind: WorldEventKind
  code: WorldEventCode
  status: WorldEventViewStatus
  announce_at: number
  starts_at: number
  ends_at: number
  finished_at: number | null
  /**
   * Environmental events. `center` is the start centre of a drifting cloud (slice 071), the only centre of a static
   * one; `drift` its heading and real-time speed (already divided by the game time scale), so `driftCenter` /
   * `regionAt` (`@server-core/world-event/drift`) place it at any instant; `current_center` the cell under its centre
   * when read (links, cards).
   */
  region: {
    center: Coordinates
    radius: number
    drift: { heading: number; cells_per_hour: number } | null
    current_center: Coordinates
  } | null
  /** Caravan, convoy, relic site (`null` until revealed). */
  point: Coordinates | null
  effects: {
    production_multiplier?: number
    movement_duration_multiplier?: number
    hides_incoming?: boolean
    espionage_penalty?: number
  } | null
  horde: {
    /** Waves already spawned. */
    wave: number
    wave_count: number
    next_wave_at: number | null
    destroyed_ratio: number
    tier: 0 | 1 | 2 | 3
  } | null
  caravan: {
    resource: ExchangeResource
    /** For the viewer's faction. */
    price: number
    remaining_lots: number
    total_lots: number
    player_remaining_lots: number
  } | null
  convoy: { remaining: Partial<Resource> } | null
  /** French text from slice 051's server content. */
  story: { title: string; body: string } | null
}

export interface WorldEventListDataResponse {
  /** Announced and active, ordered: horde, story, environment, opportunity. */
  current: WorldEventView[]
  /** Last 20 finished (« Chroniques »). */
  recent: WorldEventView[]
}

export type WorldEventListResponse = GenericResponse<WorldEventListDataResponse>

export type WorldEventGetResponse = GenericResponse<WorldEventView>

export interface HordeDetailDataResponse {
  event_id: string
  my_cities: {
    city_id: string
    name: string
    coordinates: Coordinates
    /** Power the next wave would have if spawned now (0 when no wave left). */
    next_wave_power: number
    city_power: number
    waves: { wave: number; result: 'held' | 'lost' | 'pending' | null; report_id: string | null }[]
  }[]
  /** Alliance members' cities, to plan reinforcements. */
  alliance_cities: { player_name: string; city_id: string; name: string; coordinates: Coordinates; next_wave_power: number; city_power: number }[]
  me: { score: number; rank: number | null; waves_held: number; waves_lost: number }
  top: { rank: number; player_name: string; alliance_tag: string | null; score: number }[]
  alliances: { rank: number; tag: string; name: string; score: number }[]
  server: { destroyed_ratio: number; tier: 0 | 1 | 2 | 3; horde_value_sent: number; horde_value_destroyed: number }
}

export type HordeDetailResponse = GenericResponse<HordeDetailDataResponse>
