/** Relative imports only: shared with the API client (slice 061). */

/** Name of a route, optional (default « Origine → Destination »). */
export const ROUTE_NAME_MAX_LENGTH = 40

/** « Toutes les X »: from 15 min to 7 days of game time (divided by `GAME_TIME_SCALE`). */
export const ROUTE_INTERVAL_MIN_MS = 15 * 60_000
export const ROUTE_INTERVAL_MAX_MS = 7 * 24 * 3_600_000

/** « Origine remplie à N % »: the fullest of the plastic and mushroom warehouses. */
export const ROUTE_ORIGIN_FILL_MIN = 10
export const ROUTE_ORIGIN_FILL_MAX = 100

/** Job `route.check`: every 5 minutes of game time. */
export const ROUTE_CHECK_INTERVAL_MS = 5 * 60_000

/** Trips and skips kept per route. */
export const ROUTE_LOG_LIMIT = 20

/** Upper bound of an amount, a reserve or a threshold (Postgres integer). */
export const ROUTE_MAX_INTEGER = 2_000_000_000

export const ROUTE_RESOURCES = [
  'plastic',
  'mushroom',
  'plasma',
  'water',
] as const
