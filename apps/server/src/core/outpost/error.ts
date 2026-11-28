export enum OutpostError {
  NOT_FOUND = 'outpost:not-found',
  NOT_OWNER = 'outpost:not-owner',
  LIMIT_REACHED = 'outpost:limit-reached',
  /** Sea, lake and peaks hold no outpost nor temporary camp (slice 055 §5). */
  TERRAIN_NOT_ALLOWED = 'outpost:terrain-not-allowed'
}
