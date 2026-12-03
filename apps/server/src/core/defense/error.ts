export enum DefenseError {
  NOT_FOUND = 'defense:not-found',
  ALREADY_IN_PROGRESS = 'defense:already-in-progress',
  NOT_IN_PROGRESS = 'defense:not-in-progress',
  CAPACITY_EXCEEDED = 'defense:capacity-exceeded',
  QUEUE_FULL = 'defense:queue-full',
  QUEUE_ITEM_NOT_FOUND = 'defense:queue-item-not-found',
  /** Reordering (slice 029): the sent ids are not exactly the waiting batches (stale client). */
  QUEUE_MISMATCH = 'defense:queue-mismatch',
  NOT_IN_FACTION_ROSTER = 'defense:not-in-faction-roster',
}
