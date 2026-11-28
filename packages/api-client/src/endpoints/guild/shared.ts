import type { BuildingCode } from '@server-core/building/constant/code'
import type { DefenseCode } from '@server-core/defense/constant/code'
import type { FactionCode } from '@server-core/faction/constant/code'
import type { GuildCode, GuildJobStatus, GuildServiceCode } from '@server-core/guild/constant/code'
import type { GuildExclusiveKind } from '@server-core/guild/constant/exclusive'
import type { TechnologyCode } from '@server-core/technology/constant/code'
import { GenericResponse } from '../../response'
import { Coordinates } from '../shared/coordinates'
import { Resource } from '../shared/resource'

type Goods = Pick<Resource, 'plastic' | 'mushroom' | 'plasma'>
export type GuildConvertible = 'plastic' | 'mushroom' | 'plasma'

/** One exclusive in the viewer's faction dressing (slice 056 §2 / §3). */
export interface GuildExclusiveView {
  kind: GuildExclusiveKind
  code: string
  name: string
  description: string
  /** Rules text, identical for every faction. */
  effect: string
}

export interface GuildServiceView {
  code: GuildServiceCode
  name: string
  description: string
  min_reward: number
  deadline_ms: number
  /** Delivered with « Livrer » rather than by a movement or a report. */
  direct: boolean
}

export interface GuildCatalogueEntry {
  code: GuildCode
  /** The viewer's faction name (« Corps des Bâtisseurs »…). */
  name: string
  neutral_name: string
  description: string
  domain: string
  passive: string
  boost: string
  /** Bonus per boost step: 0.1 or 0.05. */
  boost_step: number
  exclusives: GuildExclusiveView[]
  services: GuildServiceView[]
  members: number
}

/** `GET /guild`: the catalogue and the viewer's guild state. */
export interface GuildOverviewDataResponse {
  faction_code: FactionCode
  guilds: GuildCatalogueEntry[]
  membership: {
    guild_code: GuildCode | null
    joined_at: number | null
    boost_steps: number
    /** 1 → 2 (economic) or 1 → 1.5 (military). */
    boost_multiplier: number
    boost_max_steps: number
    /** Water of each next step (n = steps + 1 … 10). */
    boost_step_costs: number[]
    /** Next fade at 04:00 Europe/Paris. */
    next_fade_at: number
    change_count: number
    /** Joining is blocked until then (`null`: free). */
    cooldown_ends_at: number | null
    /** What leaving now would cost: the wait before the next join. */
    leave_cooldown_ms: number
    strikes: number
    ban_until: number | null
    delivered: number
    failed: number
    requested_delivered: number
    requested_failed: number
    research_agreement: { percent: number, until: number } | null
    /** Next use of the exclusive actions (`null`: available). */
    transfer_available_at: number | null
    raise_available_at: number | null
    road_available_at: number | null
    mapper_available_at: number | null
    /** Maison de négoce units converted today and the day's limit (0 without a house). */
    house_used: number
    house_limit: number
    house_rate: number
  }
  /** Taken jobs of the viewer (header countdowns). */
  taken_jobs: number
  open_jobs_posted: number
}

export type GuildOverviewResponse = GenericResponse<GuildOverviewDataResponse>

/** A city or cell named by a job; coordinates only for that guild's members and the job's parties. */
export interface GuildPlaceView {
  name: string | null
  owner_name: string | null
  coordinates: Coordinates | null
}

export interface GuildJobParamsView {
  city?: GuildPlaceView
  destination?: GuildPlaceView
  source?: GuildPlaceView
  target?: GuildPlaceView
  source_kind?: 'outpost' | 'wreckage'
  hours?: number
  days?: number
  engineers?: number
  min_power?: number
  radius?: number
  count?: number
  level?: number
  amount?: number
  from?: GuildConvertible
  to?: GuildConvertible
  expected?: Partial<Resource> | null
  resources?: Goods
  lost?: Partial<Record<DefenseCode, number>>
  building_code?: BuildingCode
  technology_code?: TechnologyCode
  defense_code?: DefenseCode
}

export interface GuildJobView {
  id: string
  guild_code: GuildCode
  service_code: GuildServiceCode
  service_name: string
  status: GuildJobStatus
  requester: { id: string, name: string, alliance_tag: string | null, delivered: number, failed: number }
  taker: { id: string, name: string, alliance_tag: string | null } | null
  params: GuildJobParamsView
  reward_water: number
  /** What the taker receives after the 5 % guild tax. */
  payout_water: number
  held: Goods
  posted_at: number
  taken_at: number | null
  deadline_at: number | null
  deadline_ms: number
  resolved_at: number | null
  /** For the parties only. */
  progress: { stage: 'pickup' | 'delivery' | null, stay_since: number | null, complete_at: number | null } | null
  mine: boolean
  taken_by_me: boolean
}

/** `GET /guild/board/:guild_code`. */
export interface GuildBoardDataResponse {
  guild_code: GuildCode
  open: GuildJobView[]
  posted: GuildJobView[]
  taken: GuildJobView[]
}

export type GuildBoardResponse = GenericResponse<GuildBoardDataResponse>

export interface GuildPostJobRequest {
  service_code: GuildServiceCode
  params: Record<string, unknown>
  reward: number
  city_id: string
}

export type GuildJobResponse = GenericResponse<{ job_id: string, status: GuildJobStatus }>

export type GuildActionResponse = GenericResponse<{ ok: true, received?: number, revealed?: number }>
