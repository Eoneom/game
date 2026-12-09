/** What the world event reads send (slice 053). Relative imports only: re-exported by the API client (slice 073). */
import type { Resource } from '../../shared/resource'
import type { ExchangeResource } from '../exchange/value/resource'
import type { Coordinates } from '../world/value/coordinates'
import type {
  WorldEventCode,
  WorldEventKind,
} from './constant/code'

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
    /** Slice 076: storm and mist are harmful, the Embellies favourable. */
    polarity?: 'harmful' | 'favourable'
    production_multiplier?: number
    movement_duration_multiplier?: number
    hides_incoming?: boolean
    espionage_penalty?: number
    /** Embellies (slice 076): rain `{ mushroom: 1.4, water: 1.2 }`, clear sky `{ plasma: 1.4 }`, wind `{ plastic: 1.25 }`. */
    resource_multipliers?: Partial<Resource>
    /** Clear sky (slice 076): × 1.5 on the cell's solar coefficient. */
    solar_multiplier?: number
  } | null
  /** Trouées of a storm or a mist not yet ended (slice 076), public like regions; `[]` otherwise. */
  clearings: WorldEventClearingView[]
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

/** One Trouée (slice 076): a Manhattan disc anchored on a settlement's Seat where the seeded cloud has no effect. */
export interface WorldEventClearingView {
  id: string
  center: Coordinates
  radius: number
  starts_at: number
  ends_at: number
  player_name: string
  alliance_tag: string | null
  /** Launched by the viewer. */
  mine: boolean
}

/** Why a target of an Ensemencement cannot be seeded now (slice 076). */
export type ClearingRefusal = 'not-covered-yet' | 'exists' | 'limit' | 'not-enough-resources'

/** One settlement an Ensemencement could protect (`GET /world-event/:id/clearing-options`). */
export interface ClearingTarget {
  kind: 'city' | 'outpost'
  id: string
  name: string | null
  coordinates: Coordinates
  owner_name: string
  relation: 'mine' | 'ally'
  /** When the cloud covers the target's Seat, `null` when it never does. */
  window: { from: number; to: number } | null
  /** The Trouée's end if launched now, `null` when not available. */
  ends_at: number | null
  cost: Partial<Resource>
  available: boolean
  reason: ClearingRefusal | null
}

/** `GET /world-event/:world_event_id/clearing-options?city_id=` (slice 076). */
export interface ClearingOptionsView {
  radius: number
  max_duration_ms: number
  /** Ensemencements the viewer may still launch on this event. */
  remaining: number
  targets: ClearingTarget[]
}

/** `POST /world-event/:world_event_id/clearing` (slice 076). */
export interface ClearingLaunchView {
  clearing: WorldEventClearingView
  cost: Partial<Resource>
}

export interface WorldEventListView {
  /** Announced and active, ordered: horde, story, environment, opportunity. */
  current: WorldEventView[]
  /** Last 20 finished (« Chroniques »). */
  recent: WorldEventView[]
}

/** `GET /world-event/:world_event_id/horde`: the viewer's cities, their alliance's and the rankings of a horde. */
export interface HordeDetailView {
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
