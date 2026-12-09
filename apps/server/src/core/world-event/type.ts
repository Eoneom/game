import type { ExchangeResource } from '#core/exchange/value/resource'
import type { FactionCode } from '#core/faction/constant/code'
import type { Coordinates } from '#core/world/value/coordinates'
import type {
  WorldEventCode,
  WorldEventKind,
  WorldEventSource,
  WorldEventStatus,
} from '#core/world-event/constant/code'
import type { Resource } from '#shared/resource'
import type { StoredDrift } from '#core/world-event/drift'

export type WorldEventRegion = { center: Coordinates, radius: number }

/** Parameters fixed at creation (admin) or announcement (caravan prices and demand). */
export type WorldEventParams = {
  /** Horde difficulty (0.25–3, default 1). */
  difficulty?: number
  /** Caravan resource. */
  resource?: ExchangeResource
  /** Caravan prices per faction (water per lot), fixed at announcement. */
  prices?: Partial<Record<FactionCode, number>>
  total_lots?: number
  player_cap?: number
  /** Story event code run by an admin `story_*` event (unused for scheduled codes). */
  story_code?: string
  /**
   * Track of a drifting storm or mist (slice 071): heading in degrees (0° north, 90° east) and speed in cells per game
   * hour, 0 for a static region. `region` is then the start centre. Absent on rows planned before slice 071.
   */
  drift?: StoredDrift
}

export type HordeWaveState = {
  wave: number
  cities: number
  horde_value_sent: number
  arrive_from: number
  arrive_to: number
}

/** Mutable state, written by the hooks. */
export type WorldEventState = {
  /** Horde waves already spawned, by index. */
  waves?: HordeWaveState[]
  horde_value_sent?: number
  horde_value_destroyed?: number
  /** Caravan lots sold so far. */
  sold_lots?: number
  /** Crashed convoy stash at start. */
  stash?: Resource
  /** Relic code of a « Résurgence ». */
  relic_code?: string
  /** Story effects already applied. */
  story_applied?: boolean
  /** Horde tier announced in chat so far. */
  announced_tier?: number
  /** Settlements under a drifting cloud at the previous tick (slice 071 §4): `city:<id>` / `outpost:<id>`. */
  covered?: string[]
}

/** One `world_event` row. Times in ms. */
export type WorldEventRecord = {
  id: string
  kind: WorldEventKind
  code: WorldEventCode
  status: WorldEventStatus
  source: WorldEventSource
  announce_at: number
  starts_at: number
  ends_at: number
  finished_at: number | null
  region: WorldEventRegion | null
  point: Coordinates | null
  params: WorldEventParams
  state: WorldEventState
  created_by_player_id: string | null
  created_at: number
}

export type WorldEventParticipantRecord = {
  world_event_id: string
  player_id: string
  score: number
  horde_value_destroyed: number
  waves_held: number
  waves_lost: number
  lots_sold: number
  rewarded_at: number | null
}

export type WorldEventSettingsRecord = {
  anchor_at: number
  scheduler_enabled: boolean
  /** Per-code anchors in epoch ms (slice 076): a code added later is planned from its own anchor, not the world's. */
  code_anchors: Partial<Record<string, number>>
}

/** The resources an Ensemencement costs (slice 076 §5.3): no water. */
export type ClearingCost = { plastic: number, mushroom: number, plasma: number }

/** One `world_event_clearing` row (slice 076): a Trouée in a storm or a mist above one settlement. Times in ms. */
export type WorldEventClearingRecord = {
  id: string
  world_event_id: string
  /** The launcher. */
  player_id: string
  launch_city_id: string | null
  target_kind: 'city' | 'outpost'
  target_id: string
  center: Coordinates
  radius: number
  starts_at: number
  ends_at: number
  cost: ClearingCost
  end_notified_at: number | null
  refunded_at: number | null
  created_at: number
}

/** Metadata of a `world_event` report. */
export type ReportWorldEventMetadata =
  | {
    kind: 'horde'
    code: 'ash_night'
    waves_held: number
    waves_lost: number
    score: number
    rank: number | null
    alliance_rank: number | null
    destroyed_ratio: number
    tier: number
    rewards: { label: string, resources: Partial<Resource> }[]
  }
  | {
    kind: 'environment'
    code: WorldEventCode
    region: WorldEventRegion
    ends_at: number
    /** Heading of a drifting cloud (slice 071), `null` or absent for a static one. */
    heading?: number | null
    /** Every settlement on the track, with its cover window for a drifting cloud (slice 071 §4). */
    locations: { name: string | null, coordinates: Coordinates, from?: number, to?: number }[]
  }
  | {
    kind: 'story'
    code: WorldEventCode
    title: string
    body: string
  }
  | {
    /** Slice 076: an ally opened a Trouée above one of the player's settlements. */
    kind: 'clearing'
    code: WorldEventCode
    by_player_name: string
    target: { kind: 'city' | 'outpost', name: string | null, coordinates: Coordinates }
    radius: number
    starts_at: number
    ends_at: number
  }

/** Metadata of a `caravan` report. */
export type ReportCaravanMetadata = {
  world_event_id: string | null
  resource: ExchangeResource
  lots_sold: number
  price: number
  water: number
  unsold_lots: number
}
