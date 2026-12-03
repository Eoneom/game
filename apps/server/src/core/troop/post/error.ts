/** Field post errors (slices 064 / 068). Relative imports only: re-exported by the API client. */
export enum FieldPostError {
  NOT_FOUND = 'post:not-found',
  /** « Avancer vers… » its own cell without a site visible to the player. */
  SAME_CELL = 'post:same-cell',
  /** Slice 064: troops in reconnaissance only advance or return (`POST /troop/movement` from their cell). */
  USE_ACTIONS = 'post:use-actions',
  /** « Rentrer » toward a place that is not one of the player's cities or outposts. */
  INVALID_HOME = 'post:invalid-home',
}
