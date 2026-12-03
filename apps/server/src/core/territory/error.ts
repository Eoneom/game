/** Territory errors (slice 065). Relative imports only: re-exported by the API client. */
export enum TerritoryError {
  /** A camp, outpost or city on a cell of another player's territory. The copy never names the claimant. */
  CELL_CLAIMED = 'territory:cell-claimed',
  /** « Voir sur la carte »: the movement left the viewer's territory, arrived, entered mist or was never alerted. */
  PASSAGE_NOT_VISIBLE = 'territory:passage-not-visible',
}
