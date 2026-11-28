/** Chance that a plain explore (no site) finds a « trouvaille » (slice 049). */
export const TROUVAILLE_CHANCE = 0.12
/** Human delay to answer a site event; never scaled by `GAME_TIME_SCALE`. */
export const SITE_EVENT_CHOICE_TIMEOUT_MS = 6 * 60 * 60 * 1000
/** A duplicate fragment (or none left) turns into this much water, × the site tier. */
export const FRAGMENT_DUPLICATE_WATER = 25
/** The last events a player resolved at sites of a type are skipped when drawing (variety). */
export const SITE_EVENT_VARIETY = 3
/** `chain_start: 'any'`: the player's faction-flavoured chain weighs this much more. */
export const CHAIN_START_FACTION_WEIGHT = 2
