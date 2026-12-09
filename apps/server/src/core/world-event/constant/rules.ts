import type {
  EnvironmentWorldEventCode,
  ScheduledWorldEventCode,
} from './code'
import type { Resource } from '../../../shared/resource'

const HOUR_MS = 60 * 60 * 1000
const DAY_MS = 24 * HOUR_MS

/** Real-time calendar of one scheduled code (slice 053 « Calendar rules »), before `GAME_TIME_SCALE`. */
type WorldEventCalendarRule = {
  interval_ms: number
  jitter_ms: number
  duration_ms: number
  min_duration_ms: number
  max_duration_ms: number
  announce_lead_ms: number
  first_after_anchor_ms: number
}

export const WORLD_EVENT_CALENDAR: Record<ScheduledWorldEventCode, WorldEventCalendarRule> = {
  ash_night: {
    interval_ms: 14 * DAY_MS,
    jitter_ms: 2 * DAY_MS,
    duration_ms: 36 * HOUR_MS,
    min_duration_ms: 24 * HOUR_MS,
    max_duration_ms: 48 * HOUR_MS,
    announce_lead_ms: 48 * HOUR_MS,
    first_after_anchor_ms: 10 * DAY_MS,
  },
  radioactive_storm: {
    interval_ms: 4 * DAY_MS,
    jitter_ms: DAY_MS,
    duration_ms: 12 * HOUR_MS,
    min_duration_ms: 6 * HOUR_MS,
    max_duration_ms: 24 * HOUR_MS,
    announce_lead_ms: 2 * HOUR_MS,
    first_after_anchor_ms: 2 * DAY_MS,
  },
  mist: {
    interval_ms: 4 * DAY_MS,
    jitter_ms: DAY_MS,
    duration_ms: 8 * HOUR_MS,
    min_duration_ms: 6 * HOUR_MS,
    max_duration_ms: 16 * HOUR_MS,
    announce_lead_ms: HOUR_MS,
    first_after_anchor_ms: 3 * DAY_MS,
  },
  merchant_caravan: {
    interval_ms: 3.5 * DAY_MS,
    jitter_ms: DAY_MS,
    duration_ms: 12 * HOUR_MS,
    min_duration_ms: HOUR_MS,
    max_duration_ms: 48 * HOUR_MS,
    announce_lead_ms: HOUR_MS,
    first_after_anchor_ms: 2 * DAY_MS,
  },
  crashed_convoy: {
    interval_ms: 2.5 * DAY_MS,
    jitter_ms: DAY_MS,
    duration_ms: 24 * HOUR_MS,
    min_duration_ms: HOUR_MS,
    max_duration_ms: 24 * HOUR_MS,
    announce_lead_ms: 0,
    first_after_anchor_ms: DAY_MS,
  },
  relic_surfacing: {
    interval_ms: 7 * DAY_MS,
    jitter_ms: 0,
    duration_ms: 72 * HOUR_MS,
    min_duration_ms: HOUR_MS,
    max_duration_ms: 72 * HOUR_MS,
    announce_lead_ms: 6 * HOUR_MS,
    first_after_anchor_ms: 14 * DAY_MS,
  },
  // Slice 076: the Embellies, first ones 1, 2 and 3 days after their own anchor (`code_anchors`).
  fertile_rain: {
    interval_ms: 5 * DAY_MS,
    jitter_ms: DAY_MS,
    duration_ms: 10 * HOUR_MS,
    min_duration_ms: 6 * HOUR_MS,
    max_duration_ms: 16 * HOUR_MS,
    announce_lead_ms: 2 * HOUR_MS,
    first_after_anchor_ms: DAY_MS,
  },
  clear_sky: {
    interval_ms: 5 * DAY_MS,
    jitter_ms: DAY_MS,
    duration_ms: 10 * HOUR_MS,
    min_duration_ms: 6 * HOUR_MS,
    max_duration_ms: 16 * HOUR_MS,
    announce_lead_ms: 2 * HOUR_MS,
    first_after_anchor_ms: 2 * DAY_MS,
  },
  tailwind: {
    interval_ms: 6 * DAY_MS,
    jitter_ms: 1.5 * DAY_MS,
    duration_ms: 8 * HOUR_MS,
    min_duration_ms: 4 * HOUR_MS,
    max_duration_ms: 12 * HOUR_MS,
    announce_lead_ms: HOUR_MS,
    first_after_anchor_ms: 3 * DAY_MS,
  },
}

/** Whether an environmental event hurts (storm, mist) or helps (the Embellies, slice 076). Never stored. */
export type WorldEventPolarity = 'harmful' | 'favourable'

export const WORLD_EVENT_POLARITY: Record<EnvironmentWorldEventCode, WorldEventPolarity> = {
  radioactive_storm: 'harmful',
  mist: 'harmful',
  fertile_rain: 'favourable',
  clear_sky: 'favourable',
  tailwind: 'favourable',
}

/** The polarity of any code: `null` outside the environmental family. */
export const polarityOf = (code: string): WorldEventPolarity | null => (WORLD_EVENT_POLARITY as Record<string, WorldEventPolarity | undefined>)[code] ?? null

/** « Résurgence » is checked once a (scaled) day with this chance, only when slice 050 offers a candidate. */
export const RELIC_SURFACING_DAILY_CHANCE = 0.3
export const RELIC_SURFACING_CHECK_MS = DAY_MS

/** Scheduler tick (`world-event.tick`), real time. */
export const WORLD_EVENT_TICK_INTERVAL_MS = 5 * 60 * 1000

/** Quiet hours (`gameTimeScale = 1` only): starts between 10:00 and 22:00 Europe/Paris, hordes at 18:00. */
export const WORLD_EVENT_TIME_ZONE = 'Europe/Paris'
export const QUIET_START_HOUR = 10
export const QUIET_END_HOUR = 22
export const HORDE_START_HOUR = 18

/** Concurrency (slice 053 « Overlap rules »; slice 076: 3 environmental, of which 2 harmful and 2 favourable at most). */
export const MAX_ACTIVE_ENVIRONMENT = 3
export const MAX_ACTIVE_HARMFUL = 2
export const MAX_ACTIVE_FAVOURABLE = 2
export const MAX_ACTIVE_CARAVAN = 1
export const MAX_ACTIVE_CONVOY = 2
export const MAX_ACTIVE_RELIC_SURFACING = 1
export const MAX_ACTIVE_NON_STORY = 5

/** Horde (slice 053 §1). */
export const HORDE_WAVE_INTERVAL_MS = 6 * HOUR_MS
export const HORDE_WARNING_LEAD_MS = 60 * 60 * 1000
export const HORDE_STAGGER_MAX_MS = 20 * 60 * 1000
export const HORDE_MIN_POWER = 300
export const HORDE_WAVE_FACTORS = [
  0.5,
  0.7,
  0.9,
  1.1,
  1.3,
  1.6,
  1.8,
  2.0,
] as const
export const HORDE_MIN_DIFFICULTY = 0.25
export const HORDE_MAX_DIFFICULTY = 3
export const HORDE_ORIGIN_MIN_DISTANCE = 6
export const HORDE_ORIGIN_MAX_DISTANCE = 10
/** Share of the city's unsheltered lootable stock the bone carts can carry. */
export const HORDE_LOOT_SHARE = 0.2
export const HORDE_SPAWN_BATCH = 50
/** Server ratio tiers (Bronze, Argent, Or). */
export const HORDE_TIER_THRESHOLDS = [
  0.4,
  0.6,
  0.8,
] as const
export const HORDE_POINTS_PER_HELD_WAVE = 25
export const HORDE_VALUE_PER_POINT = 100
/** Production hours granted per tier (index = tier). */
export const HORDE_TIER_REWARD_HOURS = [
  0,
  2,
  4,
  8,
] as const
export const HORDE_TIER3_WATER = 200
export const HORDE_TOP_COUNT = 10
export const HORDE_TOP_REWARD = {
  hours: 4,
  water: 500,
}
export const HORDE_FIRST_REWARD = {
  hours: 8,
  water: 1000,
}

/** Environmental regions (slice 053 §2), radii × 2.5 on the 400 × 400 continent (slice 055 §9). */
export const REGION_MIN_RADIUS = 13
export const REGION_MAX_RADIUS = 20
export const REGION_ADMIN_MIN_RADIUS = 5
export const REGION_ADMIN_MAX_RADIUS = 38
export const REGION_MIN_HUMAN_SETTLEMENTS = 3
export const STORM_PRODUCTION_MULTIPLIER = 0.7
export const STORM_MOVEMENT_MULTIPLIER = 1.25
export const MIST_MOVEMENT_MULTIPLIER = 1.1
export const MIST_ESPIONAGE_PENALTY = 1

/** Drifting storms and mists (slice 071 §7). Speeds in cells per game hour, each varied by a seeded ± 25 %. */
export const DRIFT_SPEED_CELLS_PER_GAME_HOUR: Record<EnvironmentWorldEventCode, number> = {
  radioactive_storm: 5,
  mist: 3,
  fertile_rain: 4,
  clear_sky: 3,
  tailwind: 8,
}

/** The Embellies' effects (slice 076 §1.1): resource multipliers, the clear sky's solar factor, the wind's movements. */
export const FERTILE_RAIN_MULTIPLIERS: Partial<Resource> = {
  mushroom: 1.4,
  water: 1.2,
}
export const CLEAR_SKY_MULTIPLIERS: Partial<Resource> = { plasma: 1.4 }
export const CLEAR_SKY_SOLAR_MULTIPLIER = 1.5
export const TAILWIND_MULTIPLIERS: Partial<Resource> = { plastic: 1.25 }
export const TAILWIND_MOVEMENT_MULTIPLIER = 0.8

/** Resource multipliers of each Embellie. */
export const FAVOURABLE_RESOURCE_MULTIPLIERS: Record<'fertile_rain' | 'clear_sky' | 'tailwind', Partial<Resource>> = {
  fertile_rain: FERTILE_RAIN_MULTIPLIERS,
  clear_sky: CLEAR_SKY_MULTIPLIERS,
  tailwind: TAILWIND_MULTIPLIERS,
}

/** Embellie aim (slice 076 §2.2): a settlement an Embellie swept within 7 game days counts for half. */
export const FAVOURABLE_RECENT_WINDOW_MS = 7 * DAY_MS
export const FAVOURABLE_RECENT_WEIGHT = 0.5

/** Ensemencement and Trouée (slice 076 §5). Game-hour constants go through `scaleWorldEventMs`. */
export const CLEARING_RADIUS_BY_LEVEL = [
  0,
  1,
  2,
  2,
] as const
export const CLEARING_COST_DISCOUNT_LEVEL = 3
export const CLEARING_COST_DISCOUNT = 0.75
export const CLEARING_RANGE = 10
export const CLEARING_LEAD_MS = HOUR_MS
export const CLEARING_MAX_DURATION_MS = 8 * HOUR_MS
export const CLEARING_MAX_PER_PLAYER = 3
export const CLEARING_COST_HOURS = 1
export const CLEARING_MIST_COST_FACTOR = 0.5
export const CLEARING_MIN_COST = {
  plastic: 300,
  mushroom: 300,
  plasma: 30,
} as const
export const DRIFT_SPEED_JITTER = 0.25
/** Sideways sway: a quarter radius wide, over three radii of travel. */
export const DRIFT_SWAY_AMPLITUDE_RADII = 0.25
export const DRIFT_SWAY_WAVELENGTH_RADII = 3
/** The most a lobe of the outline turns per radius travelled, in radians. */
export const DRIFT_LOBE_TURN_MAX = 0.5
/** Candidate headings of the scheduler, evenly spaced from a seeded offset. */
export const DRIFT_HEADING_CANDIDATES = 8
/** Admin speed bound (cells per game hour); 0 is a static region. */
export const DRIFT_ADMIN_MAX_SPEED = 20
/** The dashboard chip announces a cloud whose window starts within this delay (game time). */
export const DRIFT_APPROACH_NOTICE_MS = 2 * HOUR_MS
/** The track overlap test samples both clouds every 15 game minutes. */
export const DRIFT_OVERLAP_STEP_MS = 15 * 60 * 1000

/** Caravan (slice 053 §3). */
export const CARAVAN_PRICE_MULTIPLIER = 1.5
export const CARAVAN_MEDIAN_WINDOW_MS = 7 * DAY_MS
export const CARAVAN_MIN_TRADES = 5
export const CARAVAN_FALLBACK_PRICES = {
  plastic: 10,
  mushroom: 10,
  plasma: 6,
} as const
export const CARAVAN_MAX_LOTS = 3000
export const CARAVAN_LOTS_PER_ACTIVE_PLAYER = 30
export const CARAVAN_PLAYER_CAP_MIN = 10
export const CARAVAN_PLAYER_CAP_SHARE = 0.1
export const CARAVAN_REACH = 20
export const ACTIVE_PLAYER_WINDOW_MS = 7 * DAY_MS

/** Crashed convoy (slice 053 §3). */
export const CONVOY_PRODUCTION_HOURS = 6
export const CONVOY_MIN_SETTLEMENT_DISTANCE = 3

/** Rewards stay claimable this long in « Objectifs ». */
export const WORLD_EVENT_REWARD_LIFETIME_MS = 14 * DAY_MS
export const WORLD_EVENT_RECENT_LIMIT = 20
