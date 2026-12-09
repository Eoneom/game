/** Relative imports only: shared with the API client (slice 053). */
export enum WorldEventError {
  NOT_FOUND = 'world-event:not-found',
  WRONG_KIND = 'world-event:wrong-kind',
  NOT_ACTIVE = 'world-event:not-active',
  CARAVAN_NOT_HERE = 'world-event:caravan-not-here',
  CARAVAN_WRONG_RESOURCE = 'world-event:caravan-wrong-resource',
  CARAVAN_CARRIERS_ONLY = 'world-event:caravan-carriers-only',
  INVALID_SCHEDULE = 'world-event:invalid-schedule',
  OVERLAP = 'world-event:overlap',
  /** Admin drift (slice 071): heading not finite or speed outside 0–20 cells per game hour. */
  INVALID_DRIFT = 'world-event:invalid-drift',
  INVALID_STORY_EVENTS = 'world-event:invalid-story-events',
  /** Ensemencement (slice 076 §5.2). */
  CLEARING_WRONG_EVENT = 'world-event:clearing-wrong-event',
  CLEARING_LOCKED = 'world-event:clearing-locked',
  CLEARING_CITY_OCCUPIED = 'world-event:clearing-city-occupied',
  CLEARING_TARGET_INVALID = 'world-event:clearing-target-invalid',
  CLEARING_OUT_OF_RANGE = 'world-event:clearing-out-of-range',
  CLEARING_NOT_COVERED = 'world-event:clearing-not-covered',
  CLEARING_EXISTS = 'world-event:clearing-exists',
  CLEARING_LIMIT = 'world-event:clearing-limit',
}
