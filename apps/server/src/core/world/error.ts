export enum WorldError {
  ALREADY_EXISTS = 'world:already-exists',
  CELL_NOT_FOUND = 'world:cell-not-found',
  CELL_CITY_MISMATCH = 'world:cell-city-mismatch',
  CELL_OUTPOST_MISMATCH = 'world:cell-outpost-mismatch',
  INVALID_BOUNDS = 'world:invalid-bounds',
  /** Slice 064: the order needs the destination Cartographié (only `explore` and caravans reach an Inconnu cell). */
  CELL_UNKNOWN = 'world:cell-unknown',
}
