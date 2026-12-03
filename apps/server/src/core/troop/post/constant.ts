/**
 * Field posts (slices 064 / 068): a player's troops kept on a field cell on purpose. Slice 064 makes reconnaissances
 * (`kind: 'reconnaissance'`, `stance: 'hold'`); slice 068 adds halts, ambushes and interceptions on the same row.
 * Relative imports only: re-exported by the API client.
 */

export type FieldPostKind = 'reconnaissance' | 'halt'

export type FieldPostStance = 'hold' | 'ambush' | 'intercept'

/** Stay of every post (not scaled: a human delay), reset by « Prolonger » or a merging arrival. */
export const FIELD_POST_MAX_STAY_MS = 24 * 60 * 60 * 1000

/** An expedition launched on the post's own cell (its site), before game time scaling. */
export const FIELD_POST_LOCAL_EXPLORE_MS = 10 * 60 * 1000
