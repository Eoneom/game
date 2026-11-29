/** Limits of bug reports (slice 063). Shared with the web client through the API client. */
export const BUG_REPORT_DESCRIPTION_MIN_LENGTH = 10
export const BUG_REPORT_DESCRIPTION_MAX_LENGTH = 2000
export const BUG_REPORT_NOTE_MAX_LENGTH = 1000

/** The whole stored context (client part and server part), in UTF-8 bytes of its JSON. */
export const BUG_REPORT_CONTEXT_MAX_BYTES = 16 * 1024
/** Room kept for the fields the server adds (location, server version). */
export const BUG_REPORT_SERVER_CONTEXT_RESERVE_BYTES = 1024

/** The client keeps the last 10 errors of the session, each message cut to 300 characters, stack excluded. */
export const BUG_REPORT_CLIENT_ERRORS_MAX = 10
export const BUG_REPORT_CLIENT_ERROR_MESSAGE_MAX_LENGTH = 300

/** 5 reports per hour and 20 per day per player, in real time. */
export const BUG_REPORT_HOURLY_LIMIT = {
  max: 5,
  window_ms: 60 * 60 * 1000,
}
export const BUG_REPORT_DAILY_LIMIT = {
  max: 20,
  window_ms: 24 * 60 * 60 * 1000,
}

export const BUG_REPORT_ADMIN_PAGE_SIZE = 20
/** Length of the first line shown in the admin list. */
export const BUG_REPORT_FIRST_LINE_MAX_LENGTH = 140
/** Characters of the description quoted in the letter to the player. */
export const BUG_REPORT_LETTER_EXCERPT_LENGTH = 200

/** How the game signs its letters (slice 063 §5); also rendered by the web client for letters without sender. */
export const GAME_LETTER_SENDER_NAME = 'L\'équipe d\'Eoneom'
