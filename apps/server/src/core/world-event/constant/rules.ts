import type { ScheduledWorldEventCode } from './code'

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
}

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

/** Concurrency (slice 053 « Overlap rules »). */
export const MAX_ACTIVE_ENVIRONMENT = 2
export const MAX_ACTIVE_CARAVAN = 1
export const MAX_ACTIVE_CONVOY = 2
export const MAX_ACTIVE_RELIC_SURFACING = 1
export const MAX_ACTIVE_NON_STORY = 4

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
export const DRIFT_SPEED_CELLS_PER_GAME_HOUR = {
  radioactive_storm: 5,
  mist: 3,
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
