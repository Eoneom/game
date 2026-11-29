import { PlayerEntity } from '#core/player/entity'
import { GenericRepository } from '#app/port/repository/generic'

export type PlayerRepository = GenericRepository<PlayerEntity> & {
  exist(name: string): Promise<boolean>
  get(id: string): Promise<PlayerEntity>
  getByName(name: string): Promise<PlayerEntity>
  listByIds(ids: string[]): Promise<PlayerEntity[]>
  listSystemControlled(): Promise<PlayerEntity[]>
  /** Human players whose name starts with `prefix` (case-insensitive), sorted by name. */
  searchHumansByNamePrefix(args: { prefix: string, limit: number }): Promise<PlayerEntity[]>
  /** Voluntary alliance departure time (slice 033 cooldown). */
  setAllianceLeftAt(args: { player_id: string, left_at: number | null }): Promise<void>
  /** Adds `value` (≥ 0) to the cumulative `military_value` counter (slice 034); it never decreases. */
  addMilitaryValue(args: { player_id: string, value: number }): Promise<void>
  /** Displayed Title (slice 052): the achievement code whose gold tier unlocked it, `null` when none. */
  getTitleCode(player_id: string): Promise<string | null>
  setTitleCode(args: { player_id: string, title_code: string | null }): Promise<void>
  /** When the Journal opening page was shown (slice 059), `null` before. */
  getJournalOpenedAt(player_id: string): Promise<number | null>
  /** Sets `journal_opened_at` unless already set (the first time is kept). */
  markJournalOpened(args: { player_id: string, at: number }): Promise<void>
  /** Stored password hash (slice 062), `null` when the player has none (cannot log in). Never put on the entity. */
  getPasswordHash(player_id: string): Promise<string | null>
  setPasswordHash(args: { player_id: string, password_hash: string }): Promise<void>
}
