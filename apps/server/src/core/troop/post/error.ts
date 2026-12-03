/** Field post errors (slices 064 / 068). Relative imports only: re-exported by the API client. */
export enum FieldPostError {
  NOT_FOUND = 'post:not-found',
  /** « Avancer vers… » its own cell without a site visible to the player. */
  SAME_CELL = 'post:same-cell',
  /** « Rentrer » toward a place that is not one of the player's cities or outposts. */
  INVALID_HOME = 'post:invalid-home',
  /** « Reprendre » on a post that keeps no halted order (slice 068 §4.3). */
  NO_RESUME = 'post:no-resume',
  /** « Embuscade » on a post waiting for its interception target (slice 068 §4.3). */
  INTERCEPT_PENDING = 'post:intercept-pending',
  /** The carriers staying on the post could not carry the cargo left there (slice 068 §4.3). */
  CARGO_STRANDED = 'post:cargo-stranded',
  /** A settlement or another player's stationary troops stand on the cell (slice 068 §3.2). */
  CELL_NOT_FREE = 'post:cell-not-free',
}
