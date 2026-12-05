import {
  Kysely, sql
} from 'kysely'

/**
 * Slice 072 §3: indexes for the hottest game tables, which had little more than their primary key.
 *
 * Each one serves a real repository query, checked with `EXPLAIN` on a scratch copy holding enough rows
 * (the list is in the slice's implementation notes):
 * - `building (city_id, code)`: a city's buildings, one building's level, the city totals;
 * - `technology (player_id, code)`: a player's technologies, one technology's level;
 * - `troop (cell_id)`: the stacks on a cell; `troop (player_id)`: a player's troops;
 *   `troop (movement_id)` for troops on the move only: a movement's troops;
 * - `report (player_id, recorded_at DESC)`: the report list; `report (player_id) WHERE NOT was_read`: the unread
 *   count and « mark all as read »;
 * - `report_troop (report_id)`: the troops of every report loaded;
 * - `movement (player_id)`: a player's movements and the movement cap.
 *
 * `defense (city_id, code)` already exists as a unique constraint (`defense_city_id_code_unique`).
 *
 * Plain `CREATE INDEX` inside the migrator's transaction: the tables are small, so the write lock lasts
 * milliseconds, and `CONCURRENTLY` cannot run in a transaction. `IF NOT EXISTS` makes a re-run harmless.
 * Self-contained on purpose.
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`CREATE INDEX IF NOT EXISTS building_city_code_idx ON building (city_id, code)`.execute(db)
  await sql`CREATE INDEX IF NOT EXISTS technology_player_code_idx ON technology (player_id, code)`.execute(db)
  await sql`CREATE INDEX IF NOT EXISTS troop_cell_idx ON troop (cell_id)`.execute(db)
  await sql`CREATE INDEX IF NOT EXISTS troop_player_idx ON troop (player_id)`.execute(db)
  await sql`CREATE INDEX IF NOT EXISTS troop_movement_idx ON troop (movement_id) WHERE movement_id IS NOT NULL`.execute(db)
  await sql`CREATE INDEX IF NOT EXISTS report_player_recorded_idx ON report (player_id, recorded_at DESC)`.execute(db)
  await sql`CREATE INDEX IF NOT EXISTS report_player_unread_idx ON report (player_id) WHERE NOT was_read`.execute(db)
  await sql`CREATE INDEX IF NOT EXISTS report_troop_report_idx ON report_troop (report_id)`.execute(db)
  await sql`CREATE INDEX IF NOT EXISTS movement_player_idx ON movement (player_id)`.execute(db)
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`DROP INDEX IF EXISTS movement_player_idx`.execute(db)
  await sql`DROP INDEX IF EXISTS report_troop_report_idx`.execute(db)
  await sql`DROP INDEX IF EXISTS report_player_unread_idx`.execute(db)
  await sql`DROP INDEX IF EXISTS report_player_recorded_idx`.execute(db)
  await sql`DROP INDEX IF EXISTS troop_movement_idx`.execute(db)
  await sql`DROP INDEX IF EXISTS troop_player_idx`.execute(db)
  await sql`DROP INDEX IF EXISTS troop_cell_idx`.execute(db)
  await sql`DROP INDEX IF EXISTS technology_player_code_idx`.execute(db)
  await sql`DROP INDEX IF EXISTS building_city_code_idx`.execute(db)
}
