import { BuildingCode } from '#core/building/constant/code'

/** Maximum successful system-player commands committed in one tick. */
export const SYSTEM_MAX_ACTIONS_PER_TICK = 25

/** Replans of one tick after the first plan (state re-read each time). */
export const SYSTEM_MAX_REPLANS_PER_TICK = 2

/** Scouting and outpost radius: path steps from the nearest own city (slice 058 §2). */
export const SYSTEM_REACH_STEPS = 25

/** Horizon of the deficit computation, game hours (§4). */
export const SYSTEM_DEFICIT_HORIZON_HOURS = 6

/** Slice 077 §6: the army stops where its upkeep would pass 50 % of the cities' mushroom production. */
export const AI_UPKEEP_SHARE_MAX = 0.5
/** In Shortage, combat units are disbanded down to 90 % of the affordable army. */
export const AI_UPKEEP_DISBAND_TARGET = 0.9
/** A Réfectoire in the city with the largest garrison above this share of mushroom production. */
export const AI_REFECTORY_UPKEEP_SHARE = 0.2
/** Rationnement joins the research order (after Agronomie 5) above this share. */
export const AI_RATIONING_UPKEEP_SHARE = 0.15
/** Deficit weight of a comfortable resource and of one that blocks the current goal (§2). */
export const SYSTEM_DEFICIT_WEIGHT_MIN = 0.2
export const SYSTEM_DEFICIT_WEIGHT_MAX = 3

/** Outpost path factor: 1 up to 6 steps, 0.3 at 25 steps (§2). */
export const SYSTEM_OUTPOST_NEAR_STEPS = 6
export const SYSTEM_OUTPOST_FAR_FACTOR = 0.3
export const SYSTEM_OUTPOST_ROAD_FACTOR = 1.2
export const SYSTEM_OUTPOST_DEFENSIVE_FACTOR = 1.1
export const SYSTEM_OUTPOST_THREAT_FACTOR = 0.4
export const SYSTEM_OUTPOST_THREAT_STEPS = 6

/** Abandon below this share of the best open candidate, or after 48 game hours without gatherer (§2). */
export const SYSTEM_ABANDON_SCORE_RATIO = 0.4
export const SYSTEM_ABANDON_NO_GATHERER_HOURS = 48

/** Outposts full above this share of their capacity are emptied by haulers (016, kept). */
export const SYSTEM_OUTPOST_TRANSPORT_FILL_RATIO = 0.7

/** City sites (§3). */
export const SYSTEM_CITY_SITE_MIN_STEPS = 8
export const SYSTEM_CITY_SITE_MAX_STEPS = 20
export const SYSTEM_CITY_SITE_ENEMY_STEPS = 8
export const SYSTEM_CITY_SITE_SOLAR_WEIGHT = 1.25
/** Founder escort: 30 % of the idle combat power, at least 5 combat units (§3). */
export const SYSTEM_ESCORT_SHARE = 0.3
export const SYSTEM_ESCORT_MIN_UNITS = 5
/** A city younger than this (game hours) follows its build order (§3). */
export const SYSTEM_NEW_CITY_HOURS = 72

/** Build order of a new city (§3). */
export const SYSTEM_NEW_CITY_BUILD_ORDER: readonly { building: BuildingCode, level: number }[] = [
  {
    building: BuildingCode.RECYCLING_PLANT,
    level: 5,
  },
  {
    building: BuildingCode.MUSHROOM_FARM,
    level: 5,
  },
  {
    building: BuildingCode.SOLAR_PANEL,
    level: 4,
  },
  {
    building: BuildingCode.PLASTIC_WAREHOUSE,
    level: 3,
  },
  {
    building: BuildingCode.MUSHROOM_WAREHOUSE,
    level: 3,
  },
  {
    building: BuildingCode.CLONING_FACTORY,
    level: 3,
  },
]

/** Bourse (§4). */
export const SYSTEM_TRADE_SELL_FILL_RATIO = 0.7
export const SYSTEM_TRADE_BUY_MAX_PRICE_RATIO = 1.1
export const SYSTEM_TRADE_MAX_OPEN_ORDERS_PER_CITY = 2
export const SYSTEM_TRADE_MAX_COMMIT_SHARE = 0.3
export const SYSTEM_TRADE_ORDER_RENEW_HOURS = 12
export const SYSTEM_TRADE_BUY_BLOCKED_HOURS = 2
/** Lots per sell order (« a few lots at a time »). */
export const SYSTEM_TRADE_SELL_LOTS = 20

/** Wreckage within this many cells and worth at least one hauler trip (§4). */
export const SYSTEM_WRECKAGE_MAX_DISTANCE = 15

/** Defense (§5). */
export const SYSTEM_THREAT_MEMORY_DAYS = 7
export const SYSTEM_DEFENSE_THREAT_MULTIPLIER = 1.2

/** Attacks (§6). */
export const SYSTEM_SPY_REPORT_MAX_AGE_HOURS = 6
export const SYSTEM_FAIR_TARGET_SCORE_RATIO = 0.5
export const SYSTEM_FAIR_TARGET_MIN_AGE_DAYS = 3
/** Raid targets further than this (cells, straight line) are ignored. */
export const SYSTEM_RAID_MAX_DISTANCE = 45

/** Pacing (§7). */
export const SYSTEM_PACING_RECOMPUTE_HOURS = 1
export const SYSTEM_PACING_EARLY_DAYS = 3
export const SYSTEM_PACING_EARLY_ARMY_RATIO = 0.8
/** Reference without humans: 2 cities, 8 outposts, 40 combat units of power by day 7. */
export const SYSTEM_PACING_FALLBACK = {
  cities: 2,
  outposts: 8,
  army_power: 40,
  days: 7,
  /** Building level sum at day 0 and day 7. */
  building_levels_start: 20,
  building_levels_day_7: 120,
} as const

/** Value of one « combat unit » of army power (resource value, 034). */
export const SYSTEM_ARMY_POWER_UNIT_VALUE = 2500

/** Minimum Chebyshev distance between a new outpost and any settlement (016: no 8-neighbour adjacency). */
export const SYSTEM_BASE_MIN_CHEBYSHEV_FROM_SETTLEMENT = 2

/** Scouts kept per city for exploring and spying. */
export const SYSTEM_SCOUTS_PER_CITY = 3
