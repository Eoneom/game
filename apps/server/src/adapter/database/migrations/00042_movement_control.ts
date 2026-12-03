import {
  Kysely, sql
} from 'kysely'

/**
 * Slice 068: halts, redirections and interceptions. Slice 064 already created `field_post` in the shape this slice
 * needs (kind, stance, combat strategy, interception target, cargo, resume order), so only the rest is added here:
 *
 * - `movement.leg_started_at` / `leg_start_cost`: the anchor of the current leg (null → `started_at`, 0), so a halt,
 *   a redirection or a battle delay never rewrites the past; `movement.target_movement_id`: the target of an
 *   `intercept` (no foreign key, the target may vanish).
 * - `battle.context` (`attack`, `interception`, `ambush`) and `battle.post_id`: a movement may meet several posts, so
 *   the unique index on `battle.movement_id` only holds for 024 attacks.
 * - `report_interception` (missed interceptions) and `report_territory_post` (stationing alerts).
 *
 * Every existing row keeps its meaning: movements in flight are timed from `started_at` as before, every battle is an
 * attack. The existing human field stacks become halt posts at boot (`ensureFieldPosts`), not here: migrations never
 * import app code. Self-contained on purpose.
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await db.schema
    .alterTable('movement')
    .addColumn('leg_started_at', 'timestamptz')
    .addColumn('leg_start_cost', 'double precision', (col) => col.notNull().defaultTo(0))
    .addColumn('target_movement_id', 'uuid')
    .execute()
  await sql`CREATE INDEX movement_target_movement_id_idx ON movement (target_movement_id) WHERE target_movement_id IS NOT NULL`.execute(db)

  await db.schema
    .alterTable('battle')
    .addColumn('context', 'text', (col) => col.notNull().defaultTo('attack')
      .check(sql`context IN ('attack', 'interception', 'ambush')`))
    .addColumn('post_id', 'uuid')
    .execute()
  await db.schema.dropIndex('battle_movement_id_unique_idx').execute()
  await sql`CREATE UNIQUE INDEX battle_movement_id_unique_idx ON battle (movement_id) WHERE context = 'attack'`.execute(db)
  await sql`CREATE INDEX battle_movement_id_idx ON battle (movement_id)`.execute(db)

  await sql`CREATE INDEX field_post_intercept_movement_idx ON field_post (intercept_movement_id) WHERE stance = 'intercept'`.execute(db)

  await db.schema
    .createTable('report_interception')
    .addColumn('report_id', 'uuid', (col) => col.primaryKey().references('report.id').onDelete('cascade'))
    .addColumn('outcome', 'text', (col) => col.notNull())
    .addColumn('target_owner_player_id', 'uuid', (col) => col.references('player.id').onDelete('set null'))
    .addColumn('x', 'integer', (col) => col.notNull())
    .addColumn('y', 'integer', (col) => col.notNull())
    .execute()

  await db.schema
    .createTable('report_territory_post')
    .addColumn('report_id', 'uuid', (col) => col.primaryKey().references('report.id').onDelete('cascade'))
    .addColumn('post_owner_player_id', 'uuid', (col) => col.references('player.id').onDelete('set null'))
    .addColumn('metadata_json', 'jsonb', (col) => col.notNull())
    .execute()
  await db.schema.createIndex('report_territory_post_owner_idx').on('report_territory_post').column('post_owner_player_id').execute()
}

export async function down(db: Kysely<unknown>): Promise<void> {
  // The reports and battles of this slice mean nothing to the code before it; the full unique index needs one battle
  // per movement again.
  await sql`DELETE FROM report WHERE type IN ('interception', 'territory_post')`.execute(db)
  await sql`DELETE FROM report WHERE id IN (
    SELECT report_battle.report_id FROM report_battle JOIN battle ON battle.id = report_battle.battle_id WHERE battle.context <> 'attack'
  )`.execute(db)
  await sql`DELETE FROM battle WHERE context <> 'attack'`.execute(db)
  await sql`DELETE FROM data_backfill WHERE key = 'field_posts'`.execute(db)
  await sql`DELETE FROM player_counter WHERE code = 'field_encounters_won'`.execute(db)
  await sql`DELETE FROM player_achievement WHERE code = 'ambusher'`.execute(db)
  // Halts, ambushes and interceptions were not field posts before: their troops stay as bare field stacks, their cargo
  // is lost with the row. Movements of the new actions become explores: on arrival they head home.
  await sql`DELETE FROM field_post WHERE kind <> 'reconnaissance' OR stance <> 'hold'`.execute(db)
  await sql`UPDATE field_post SET plastic = 0, mushroom = 0, plasma = 0, water = 0, resume_json = NULL, combat_strategy = NULL,
    intercept_movement_id = NULL, intercept_meet_at = NULL`.execute(db)
  await sql`UPDATE movement SET action = 'explore', target_movement_id = NULL WHERE action IN ('intercept', 'ambush')`.execute(db)

  await db.schema.dropTable('report_territory_post').execute()
  await db.schema.dropTable('report_interception').execute()
  await sql`DROP INDEX IF EXISTS field_post_intercept_movement_idx`.execute(db)
  await sql`DROP INDEX IF EXISTS battle_movement_id_idx`.execute(db)
  await db.schema.dropIndex('battle_movement_id_unique_idx').execute()
  await db.schema.createIndex('battle_movement_id_unique_idx').on('battle').column('movement_id').unique().execute()
  await db.schema.alterTable('battle').dropColumn('post_id').dropColumn('context').execute()
  await sql`DROP INDEX IF EXISTS movement_target_movement_id_idx`.execute(db)
  await db.schema
    .alterTable('movement')
    .dropColumn('target_movement_id')
    .dropColumn('leg_start_cost')
    .dropColumn('leg_started_at')
    .execute()
}
