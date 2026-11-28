export enum CityError {
  ALREADY_EXISTS = 'city:already-exists',
  NOT_FOUND = 'city:not-found',
  NOT_ENOUGH_RESOURCES = 'city:not-enough-resources',
  NOT_ENOUGH_SPACE = 'city:not-enough-space',
  NOT_OWNER = 'city:not-owner',
  LIMIT_REACHED = 'city:limit-reached',
  NO_SETTLER_AVAILABLE = 'city:no-settler-available',
  CANNOT_SETTLE_ON_PERMANENT_OUTPOST = 'city:cannot-settle-on-permanent-outpost',
  /** No city on sea, lake, peaks, mountains nor drowned cities (slice 055 §5). */
  TERRAIN_NOT_LIVABLE = 'city:terrain-not-livable'
}
