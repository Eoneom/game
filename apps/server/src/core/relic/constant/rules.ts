/** Numbers of the relic engine (slice 050). Relative imports only: shared with the API client. */

/** Copies of each relic in a world, created at boot. */
export const RELIC_COPIES_PER_WORLD = 3

/** Copies a player may hold at once, every state but `unclaimed` counted. */
export const RELIC_HOLD_LIMIT = 3

/** Theft on capture: `clamp(BASE − PER_LEVEL × reliquary + CARRIER × [carrier] + Σ deltas, MIN, MAX)`. */
export const RELIC_THEFT_BASE = 0.55
export const RELIC_THEFT_PER_RELIQUARY_LEVEL = 0.08
export const RELIC_THEFT_CARRIER_BONUS = 0.10
export const RELIC_THEFT_MIN = 0.10
export const RELIC_THEFT_MAX = 0.90

/** « Étudier »: reveals the first unrevealed hidden power. */
export const RELIC_STUDY_COST = {
  plastic: 0,
  mushroom: 0,
  plasma: 5000,
  water: 500,
} as const
/** 8 h × (1 − 0.1 × (level − 2)), scaled by `GAME_TIME_SCALE`. */
export const RELIC_STUDY_BASE_SECONDS = 8 * 3600
export const RELIC_STUDY_SPEEDUP_PER_LEVEL = 0.1

/** « Éveiller »: wakes a dormant copy. */
export const RELIC_AWAKEN_COST = {
  plastic: 0,
  mushroom: 0,
  plasma: 30000,
  water: 3000,
} as const
export const RELIC_AWAKEN_SECONDS = 48 * 3600

/**
 * Transfer between own cities along the fastest path (slice 055): 2 500 ms per plain step (1 ms per distance unit, as
 * the 10 000 ms per cell of the 100 × 100 world) / speed, scaled; 24 h between two transfers of a copy.
 */
export const RELIC_TRANSFER_MS_PER_STEP = 2_500
export const RELIC_TRANSFER_SPEED = 1.0
export const RELIC_TRANSFER_COOLDOWN_S = 24 * 3600

/** Reliquaire levels that unlock each action. */
export const RELIQUARY_STUDY_LEVEL = 2
export const RELIQUARY_REBUILD_LEVEL = 3
export const RELIQUARY_AWAKEN_LEVEL = 5
export const RELIQUARY_MAX_LEVEL = 5

/** A `held_for_s` world trigger needs at least one hour of holding. */
export const RELIC_WORLD_TRIGGER_MIN_HELD_S = 3600
