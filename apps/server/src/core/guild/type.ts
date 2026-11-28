import type { BuildingCode } from '#core/building/constant/code'
import type { DefenseCode } from '#core/defense/constant/code'
import type { FactionCode } from '#core/faction/constant/code'
import type {
  GuildCode,
  GuildJobStatus,
  GuildServiceCode,
} from '#core/guild/constant/code'
import type { TechnologyCode } from '#core/technology/constant/code'
import type { Coordinates } from '#core/world/value/coordinates'
import type { Resource } from '#shared/resource'

/** `player.guild_strikes_json`: strike dates (game time) and the ban they caused. */
export interface GuildStrikes {
  at: number[]
  ban_until: number | null
}

/** `player.guild_state_json`: per-player cooldowns, history and the research agreement a requester enjoys. */
export interface GuildPlayerState {
  /** Member record (§5 « Board view »). */
  delivered: number
  failed: number
  /** Requester record: jobs posted that were delivered / that failed a deadline. */
  requested_delivered: number
  requested_failed: number
  transfer_used_at?: number
  raise_busy_until?: number
  road_used_at?: number
  mapper_used_at?: number
  /** Maison de négoce: units converted during the current 04:00 day. */
  house_day?: string
  house_used?: number
  /** « Accord de recherche » received: research cost −percent until `until`. */
  research_agreement?: { percent: number, until: number } | null
  /** Defenses lost in battles of the last 72 h, per city (« Réparation »), recorded for every human player. */
  defense_losses?: { city_id: string, at: number, lost: Partial<Record<DefenseCode, number>> }[]
}

export const EMPTY_GUILD_PLAYER_STATE: GuildPlayerState = {
  delivered: 0,
  failed: 0,
  requested_delivered: 0,
  requested_failed: 0,
}

/** A player's guild columns (slice 056 §9). */
export interface GuildMembership {
  player_id: string
  faction_code: FactionCode
  system_controlled: boolean
  guild_code: GuildCode | null
  joined_at: number | null
  left_at: number | null
  change_count: number
  boost_steps: number
  strikes: GuildStrikes
  state: GuildPlayerState
}

type ResourceAmounts = Pick<Resource, 'plastic' | 'mushroom' | 'plasma'>

export type ConvertibleResource = 'plastic' | 'mushroom' | 'plasma'

/** Parameters of each service, validated by `GuildParams.validate`. */
export type GuildJobParams =
  | { service: GuildServiceCode.ASSISTED_BUILD, city_id: string, hours: number, engineers: number }
  | { service: GuildServiceCode.RAISE, city_id: string, building_code: BuildingCode }
  | { service: GuildServiceCode.KNOWLEDGE_TRANSFER, technology_code: TechnologyCode, requester_level: number }
  | { service: GuildServiceCode.RESEARCH_AGREEMENT, days: number }
  | { service: GuildServiceCode.ORDER, city_id: string, resources: ResourceAmounts }
  | { service: GuildServiceCode.CONVERSION, city_id: string, from: ConvertibleResource, amount: number, to: ConvertibleResource }
  | { service: GuildServiceCode.TRANSPORT, origin_city_id: string, destination_city_id: string, resources: ResourceAmounts }
  | { service: GuildServiceCode.REPATRIATION, source: Coordinates, source_kind: 'outpost' | 'wreckage', city_id: string }
  | { service: GuildServiceCode.PAID_REINFORCEMENT, city_id: string, min_power: number, hours: number }
  | { service: GuildServiceCode.COMMISSIONED_RAID, target_city_id: string }
  | { service: GuildServiceCode.REPAIR, city_id: string, lost: Partial<Record<DefenseCode, number>> }
  | { service: GuildServiceCode.FORTIFICATION, city_id: string, defense_code: DefenseCode, count: number }
  | { service: GuildServiceCode.COMMISSIONED_EXPEDITION, site_id: string, coordinates: Coordinates }
  | { service: GuildServiceCode.SCOUTING, coordinates: Coordinates, radius: number }
  | { service: GuildServiceCode.COMMISSIONED_SPY, target: Coordinates, target_player_id: string }
  | { service: GuildServiceCode.SALVAGE, cell: Coordinates, city_id: string }

/**
 * `guild_job.waiting_for_json`: what the completion trigger looks for (§5) and the progress of multi-step services.
 * `cell_id` is the cell the taker's movement must reach; `stage` tracks pickup → delivery services.
 */
export interface GuildJobWaiting {
  cell_id?: string
  city_id?: string
  target_player_id?: string
  /** Pickup services: `pickup` until the carriers loaded the goods, then `delivery` toward `city_id`. */
  stage?: 'pickup' | 'delivery'
  /** The movement carrying the goods toward the requester (`delivery` stage). */
  movement_id?: string
  /** Stay services: since when the taker's troops stand in the city. */
  stay_since?: number | null
  /** Fortification: when the defenses are finished. */
  complete_at?: number | null
  /** The taker's city that receives the reward, chosen when taking. */
  payout_city_id?: string
  /** Conversion: output expected at the rate of the taker's Maison de négoce when taken. */
  expected?: Partial<Resource>
}

export interface GuildJob {
  id: string
  faction_code: FactionCode
  guild_code: GuildCode
  service_code: GuildServiceCode
  requester_id: string
  taker_id: string | null
  status: GuildJobStatus
  params: GuildJobParams
  reward_water: number
  /** Everything taken from the payer: the water reward plus any resources the service holds. */
  escrow: Resource
  payer_city_id: string
  posted_at: number
  taken_at: number | null
  deadline_at: number | null
  resolved_at: number | null
  waiting_for: GuildJobWaiting
}

/** Every multiplier the rest of the game reads from a player's guild (1 / 0 / false when neutral). */
export interface GuildBonuses {
  guild_code: GuildCode | null
  boost_steps: number
  /** Boost multiplier of the player's guild (1 without guild). */
  boost: number
  building_queue_extra: number
  building_duration: number
  building_cost: number
  research_cost: number
  research_duration: number
  research_queue_extra: number
  exchange_orders_extra: number
  exchange_convoy_speed: number
  water_production: number
  carrier_capacity: number
  return_carrier_speed: number
  non_combat_speed: number
  movement_cap_extra: number
  troop_attack: number
  defense_duration: number
  defense_power: number
  site_hint: boolean
  site_visibility: number
  site_reward: number
  espionage_extra: number
  spy_strength: number
  salvage_capacity: number
  hidden_wreckage_visible: boolean
  relic_study_speed: number
  relic_hint: boolean
  fragment_chance_bonus: number
}
