export enum BuildingError {
  NOT_FOUND = 'building:not-found',
  ALREADY_IN_PROGRESS = 'building:already-in-progress',
  NOT_IN_PROGRESS = 'building:not-in-progress',
  QUEUE_FULL = 'building:queue-full',
  QUEUE_ITEM_NOT_FOUND = 'building:queue-item-not-found',
  /** Reordering (slice 007): the sent ids are not exactly the waiting rows (stale client). */
  QUEUE_MISMATCH = 'building:queue-mismatch',
  /** Reordering (slice 007): two waiting upgrades of the same building keep their relative order. */
  QUEUE_ORDER_INVALID = 'building:queue-order-invalid',
  /** Slice 050: `BUILDING_MAX_LEVEL` (the Reliquaire stops at 5). */
  MAX_LEVEL_REACHED = 'building:max-level-reached',
  /** Slice 050 « Discovery »: a Reliquaire cannot be started before the player has a relic clue (slice 059). */
  RELIQUARY_UNDISCOVERED = 'building:reliquary-undiscovered'
}
