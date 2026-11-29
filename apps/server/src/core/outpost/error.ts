export enum OutpostError {
  NOT_FOUND = 'outpost:not-found',
  NOT_OWNER = 'outpost:not-owner',
  LIMIT_REACHED = 'outpost:limit-reached',
  /** Sea, lake and peaks hold no outpost nor temporary camp (slice 055 §5). */
  TERRAIN_NOT_ALLOWED = 'outpost:terrain-not-allowed',
  /** Abandon refused while a battle runs on the outpost, own troops travel to it or an improvement is under way (058). */
  ABANDON_BLOCKED = 'outpost:abandon-blocked'
}
