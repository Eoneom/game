/** Relative imports only: shared with the API client (slice 060). */
export enum TerraformError {
  INVALID_TRACK = 'terraform:invalid-track',
  INVALID_TIER = 'terraform:invalid-tier',
  /** Outposts improve plastic and mushroom only (`deep_drill`, `mycelium_beds`). */
  INVALID_TYPE = 'terraform:invalid-type',
  /** The (source) city's Station de terraformation is below the tier's level. */
  STATION_LEVEL = 'terraform:station-level',
  /** A project already runs in this city, or an improvement order on this outpost. */
  BUSY = 'terraform:busy',
  /** The effective coefficient already reached 3.5. */
  CAP_REACHED = 'terraform:cap-reached',
  NOT_ENOUGH_CARRIERS = 'terraform:not-enough-carriers',
  OUTPOST_TEMPORARY = 'terraform:outpost-temporary',
  /** Nothing to cancel or resume. */
  NOT_FOUND = 'terraform:not-found',
  /** The convoy travels: the order can only be cancelled once its work started. */
  CONVOY_UNDER_WAY = 'terraform:convoy-under-way',
  NOT_PAUSED = 'terraform:not-paused',
  /** « Ingénieur » asked but none is free in the source city. */
  NO_ENGINEER = 'terraform:no-engineer',
}
