const DAY_MS = 24 * 60 * 60 * 1000

/** Session lifetimes (slice 062), in real time (never scaled by `GAME_TIME_SCALE`). */
export const SESSION_ABSOLUTE_LIFETIME_MS = 30 * DAY_MS
export const SESSION_IDLE_LIFETIME_MS = 7 * DAY_MS
export const SESSION_LAST_ACTION_PRECISION_MS = 60 * 1000
/** Daily `auth.session.purge` job. */
export const SESSION_PURGE_INTERVAL_MS = DAY_MS

/** Password length, in characters (slice 062). */
export const PASSWORD_MIN_LENGTH = 8
export const PASSWORD_MAX_LENGTH = 128
