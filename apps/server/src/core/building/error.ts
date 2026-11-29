export enum BuildingError {
  NOT_FOUND = 'building:not-found',
  ALREADY_IN_PROGRESS = 'building:already-in-progress',
  NOT_IN_PROGRESS = 'building:not-in-progress',
  QUEUE_FULL = 'building:queue-full',
  QUEUE_ITEM_NOT_FOUND = 'building:queue-item-not-found',
  /** Slice 050: `BUILDING_MAX_LEVEL` (the Reliquaire stops at 5). */
  MAX_LEVEL_REACHED = 'building:max-level-reached',
  /** Slice 050 « Discovery »: a Reliquaire cannot be started before the player has a relic clue (slice 059). */
  RELIQUARY_UNDISCOVERED = 'building:reliquary-undiscovered'
}
