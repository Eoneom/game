/** Bug reports from players (slice 063). */
export enum BugReportError {
  DESCRIPTION_TOO_SHORT = 'bug-report:description-too-short',
  DESCRIPTION_TOO_LONG = 'bug-report:description-too-long',
  NOT_FOUND = 'bug-report:not-found',
  ALREADY_CLOSED = 'bug-report:already-closed',
  ALREADY_OPEN = 'bug-report:already-open',
  OUTCOME_INVALID = 'bug-report:outcome-invalid',
  NOTE_TOO_LONG = 'bug-report:note-too-long',
  /** System-controlled players never report (they cannot log in anyway). */
  SYSTEM_PLAYER = 'bug-report:system-player',
  /**
   * Over the hourly or daily limit. The value is the HTTP client's `request:rate-limited`, which the web already
   * handles; answered with HTTP 429 (slice 073).
   */
  RATE_LIMITED = 'request:rate-limited',
}
