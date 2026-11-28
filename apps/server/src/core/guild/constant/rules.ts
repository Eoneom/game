/** Relative imports only: re-exported by the API client. Numbers of slice 056 (first balance pass). */
import { GuildServiceCode } from './code'

const HOUR_MS = 60 * 60 * 1000
const DAY_MS = 24 * HOUR_MS

/** §1: joining again waits `3 days × guild_change_count` (game time). */
export const GUILD_COOLDOWN_PER_CHANGE_MS = 3 * DAY_MS

/** §4: ten steps per boost; each step `BOOST_STEP_COST × n²` water. */
export const GUILD_BOOST_MAX_STEPS = 10
export const GUILD_BOOST_STEP_COST = 1_000
export const GUILD_BOOST_STEP_ECONOMIC = 0.1
export const GUILD_BOOST_STEP_MILITARY = 0.05

/** §5: a requester has at most 5 open jobs, a member holds at most 2 taken jobs. */
export const GUILD_MAX_OPEN_JOBS = 5
export const GUILD_MAX_TAKEN_JOBS = 2
/** An open job without taker for 7 days is refunded. */
export const GUILD_JOB_EXPIRY_MS = 7 * DAY_MS
export const GUILD_DEFAULT_DEADLINE_MS = 48 * HOUR_MS
/** Destroyed on delivery (a water sink). */
export const GUILD_TAX_RATE = 0.05

/** Strikes: 24 h ban for one, 7 days once 3 fall within 30 days. */
export const GUILD_STRIKE_BAN_MS = DAY_MS
export const GUILD_STRIKE_HEAVY_BAN_MS = 7 * DAY_MS
export const GUILD_STRIKE_HEAVY_COUNT = 3
export const GUILD_STRIKE_WINDOW_MS = 30 * DAY_MS

/** Delivery deadline per service once taken (game time). */
export const GUILD_SERVICE_DEADLINE_MS: Partial<Record<GuildServiceCode, number>> = {
  [GuildServiceCode.COMMISSIONED_RAID]: 72 * HOUR_MS,
  [GuildServiceCode.PAID_REINFORCEMENT]: 72 * HOUR_MS,
}

/** Minimum reward in water per service; « Transfert de savoir » also has a price-based floor (§5). */
export const GUILD_SERVICE_MIN_REWARD: Record<GuildServiceCode, number> = {
  [GuildServiceCode.ASSISTED_BUILD]: 500,
  [GuildServiceCode.RAISE]: 2_000,
  [GuildServiceCode.KNOWLEDGE_TRANSFER]: 500,
  [GuildServiceCode.RESEARCH_AGREEMENT]: 1_000,
  [GuildServiceCode.ORDER]: 200,
  [GuildServiceCode.CONVERSION]: 200,
  [GuildServiceCode.TRANSPORT]: 200,
  [GuildServiceCode.REPATRIATION]: 300,
  [GuildServiceCode.PAID_REINFORCEMENT]: 1_000,
  [GuildServiceCode.COMMISSIONED_RAID]: 1_500,
  [GuildServiceCode.REPAIR]: 500,
  [GuildServiceCode.FORTIFICATION]: 500,
  [GuildServiceCode.COMMISSIONED_EXPEDITION]: 500,
  [GuildServiceCode.SCOUTING]: 300,
  [GuildServiceCode.COMMISSIONED_SPY]: 500,
  [GuildServiceCode.SALVAGE]: 300,
}
/** « Transfert de savoir »: at least 10 % of the level's cost in water at the last Bourse prices. */
export const GUILD_TRANSFER_MIN_REWARD_RATE = 0.1

/** Passives (§3). */
export const BUILDERS_EXTRA_QUEUE_SLOTS = 1
export const SCHOLARS_RESEARCH_COST = 0.9
export const MERCHANTS_EXTRA_ORDERS = 2
export const MERCHANTS_CONVOY_SPEED = 1.25
export const HAULERS_CARRIER_CAPACITY = 1.2
export const HAULERS_RETURN_SPEED = 1.25
export const ARMY_EXTRA_MOVEMENTS = 1
export const WARDENS_DEFENSE_DURATION = 0.75
export const DIGGERS_SITE_VISIBILITY = 1.5
export const SHADOWS_EXTRA_ESPIONAGE = 1

/** Exclusives (§3). */
export const WORKSHOP_RAISE_COST_FACTOR = 3
export const ENGINEER_SPEED_EACH = 0.05
export const ENGINEER_SPEED_CAP = 0.5
export const PREFAB_COST_PER_LEVEL = 0.03
export const LIBRARY_SPEED_PER_LEVEL = 0.04
export const LIBRARY_TRANSFER_LEVEL = 5
export const REVERSE_STUDY_SPEED_PER_LEVEL = 0.15
export const REVERSE_HINT_LEVEL = 3
export const METHOD_EXTRA_QUEUE_LEVELS: readonly number[] = [
  5,
  10 
]
export const HOUSE_BASE_RATE = 0.6
export const HOUSE_RATE_PER_LEVEL = 0.03
export const HOUSE_DAILY_UNITS_PER_LEVEL = 20_000
/** Plasma counts 4 × in a conversion. */
export const HOUSE_RESOURCE_VALUE = {
  plastic: 1,
  mushroom: 1,
  plasma: 4 
} as const
export const RELAY_SPEED_PER_LEVEL = 0.05
export const ROAD_RELAY_LEVEL = 3
export const ROAD_MAX_CELLS = 10
export const ROAD_COOLDOWN_MS = 7 * DAY_MS
export const BARRACKS_RECRUIT_PER_LEVEL = 0.03
export const BREACHER_DEFENSE_DAMAGE = 2
export const BULWARK_ABSORB = 0.1
export const REPAIR_RESTORE_PER_LEVEL = 0.05
export const DIGGER_HAUL_BONUS = 0.25
export const MAPPER_COOLDOWN_MS = 7 * DAY_MS
export const STRATIGRAPHY_FRAGMENT_PER_LEVEL = 0.02
export const SHADE_SPY_WORTH = 3
export const SHADE_DETECTION_LEVEL = 5
export const SCAVENGER_COLLECT_CAPACITY = 2
export const DEN_SPY_MALUS_PER_LEVEL = 0.1

/** Services (§3). */
export const TRANSFER_LEVEL_GAP = 2
export const TRANSFER_COOLDOWN_MS = 7 * DAY_MS
export const REPAIR_SERVICE_WINDOW_MS = 72 * HOUR_MS
export const REPAIR_SERVICE_STAY_MS = 6 * HOUR_MS
export const REPAIR_SERVICE_RESTORE = 0.3
