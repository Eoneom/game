/**
 * Territory (slice 065): the cells claimed around cities and permanent outposts. Manhattan distance, like the vision
 * discs of slice 064 (a radius r claims 2r² + 2r + 1 cells). Temporary camps have no entry: they claim nothing.
 * Relative imports only: re-exported by the API client.
 */
export const TERRITORY_RADIUS = {
  city: 3,
  permanent_outpost: 1,
} as const

/** A grouped passage report takes new passages of the same mover for this long (game time), while unread. */
export const PASSAGE_GROUP_WINDOW_MS = 15 * 60 * 1000

/** Passages one grouped report holds at most. */
export const PASSAGE_GROUP_MAX = 20

/** Détection level from which the owner gets passage alerts (aligned with incoming attacks, slice 030). */
export const PASSAGE_DETECTION_LEVEL = 1
