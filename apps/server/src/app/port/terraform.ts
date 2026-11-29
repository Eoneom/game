import type { CellImprovement } from '#core/terraform/type'

/**
 * What earlier slices ask terraforming (slice 060): the improvement shown in a spy report, and the battle hook (a
 * captured settlement loses its running project or work, a battle the outpost did not win pauses its work). Tests
 * bind a neutral adapter.
 */
export interface TerraformPort {
  /** The cell's bonuses when it has any, `null` otherwise. */
  cellImprovement(args: { cell_id: string }): Promise<CellImprovement | null>
  /** After a battle on a settlement (outcomes written). */
  onSettlementBattle(args: {
    target: { kind: 'city' | 'outpost', id: string }
    /** Owner of the settlement before the battle. */
    defender_player_id: string
    /** The settlement changed hands. */
    captured: boolean
    /** The defender won (draws and losses without capture pause an outpost's work). */
    defender_held: boolean
    at: number
  }): Promise<void>
}
