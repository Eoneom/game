import type { ExchangeResource } from '@server-core/exchange/value/resource'
import { Coordinates } from '../endpoints/shared/coordinates'
import { Resource } from '../endpoints/shared/resource'

/** `world_event` report details (slice 053): horde summary, environment notice or story text. */
export type ReportWorldEventMetadata = { world_event_id: string } & (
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
    rewards: { label: string; resources: Partial<Resource> }[]
  }
  | {
    kind: 'environment'
    code: string
    region: { center: Coordinates; radius: number }
    ends_at: number
    /** Heading of a drifting cloud (slice 071), `null` or absent for a static one. */
    heading?: number | null
    /** Settlements on the track; `from` / `to`: their cover window (drifting cloud, slice 071). */
    locations: { name: string | null; coordinates: Coordinates; from?: number; to?: number }[]
  }
  | {
    kind: 'story'
    code: string
    title: string
    body: string
  }
  | {
    /** Slice 076: an ally opened a Trouée above one of the player's settlements. */
    kind: 'clearing'
    code: string
    by_player_name: string
    target: { kind: 'city' | 'outpost'; name: string | null; coordinates: Coordinates }
    radius: number
    starts_at: number
    ends_at: number
  }
)

/** `caravan` report details (slice 053): one sale to a merchant caravan. */
export type ReportCaravanMetadata = {
  world_event_id: string | null
  resource: ExchangeResource
  lots_sold: number
  price: number
  water: number
  unsold_lots: number
}
