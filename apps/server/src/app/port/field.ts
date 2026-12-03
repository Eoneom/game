import type { MovementEntity } from '#core/troop/movement/entity'
import type { Coordinates } from '#core/world/value/coordinates'

/**
 * What earlier slices ask the field control of slice 068: encounters on a newly planned path and the posts left
 * after a battle. Specs that do not test it bind a neutral adapter: nothing is scheduled, no post is made.
 */
export interface FieldPort {
  /**
   * A movement was created, redirected or sent home: `field.encounter` jobs for the hostile ambushes on its remaining
   * path (§7.2 step 1). Hordes and exchange convoys are skipped.
   */
  onMovementPlanned(args: { movement: MovementEntity, at: number }): Promise<void>
  /**
   * A player's troops were left standing on a field cell by a battle (024 occupation survivors, an attack retreating
   * to its origin cell): they join an own post, become a `halt` post, or go home when the cell is not free (§4.2).
   * Nothing happens on an own city or outpost.
   */
  settleFieldStack(args: { player_id: string, coordinates: Coordinates, at: number }): Promise<void>
}
