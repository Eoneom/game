export enum TechnologyError {
  ALREADY_IN_PROGRESS = 'technology:already-in-progress',
  NOT_FOUND = 'technology:not-found',
  NOT_IN_PROGRESS = 'technology:not-in-progress',
  QUEUE_FULL = 'technology:queue-full',
  QUEUE_ITEM_NOT_FOUND = 'technology:queue-item-not-found',
  /** Reordering (slice 008): the sent ids are not exactly the waiting rows (stale client). */
  QUEUE_MISMATCH = 'technology:queue-mismatch',
  /** Reordering (slice 008): two waiting researches of the same technology keep their relative order. */
  QUEUE_ORDER_INVALID = 'technology:queue-order-invalid'
}
