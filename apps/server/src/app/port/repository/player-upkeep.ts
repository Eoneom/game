import type { TroopCode } from '#core/troop/constant/code'
import type { TroopEntity } from '#core/troop/entity'
import type { PlayerUpkeepState } from '#core/troop/upkeep'
import type { ReportUpkeepMetadata } from '#core/troop/view'

/** Units of one Player and code on one cell, or in movements (`cell_id` null), summed (slice 077 §2.1). */
export interface UpkeepStackRow {
  player_id: string
  code: TroopCode
  cell_id: string | null
  count: number
}

/** Key of the boot step that sends the rollout Letter (slice 077 §11). */
export const TROOP_UPKEEP_LETTER_BACKFILL_KEY = 'troop_upkeep_letter'

/** `player_upkeep` rows, the upkeep's grouped troop read and the `upkeep` reports (slice 077). */
export interface PlayerUpkeepRepository {
  get(player_id: string): Promise<PlayerUpkeepState | null>
  listAll(): Promise<PlayerUpkeepState[]>
  /** Insert or update by `player_id`. */
  save(state: PlayerUpkeepState): Promise<void>
  /**
   * Every troop with units, grouped by Player, code and cell (`cell_id` null for every movement of the Player); troops
   * of Horde movements (`world_event_id` set) are left out. One query; `player_id` narrows it to one Player.
   */
  listStacks(query?: { player_id?: string }): Promise<UpkeepStackRow[]>
  /** The Player's stacks with units on a cell (every position but movements): what Desertion may take. */
  listStationed(player_id: string): Promise<TroopEntity[]>
  /** Cells with a battle in progress: Desertion skips them. */
  listBattleCellIds(): Promise<string[]>
  saveReport(entry: { report_id: string, metadata: ReportUpkeepMetadata }): Promise<void>
  getReport(report_id: string): Promise<ReportUpkeepMetadata | null>
}
