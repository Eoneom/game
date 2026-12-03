import {
  Kysely, sql
} from 'kysely'

/**
 * Slice 070: occupation, militia and revolt. Settlements are occupied, never taken.
 *
 * - `occupation`: one row per occupation, open while `ended_at` is null (at most one per place); the tribute stock,
 *   the resistance, the sabotage carry and the pending sabotage report, the revolt cooldown.
 * - `city` / `outpost`: the militia (`militia_count` after the last battle and `militia_updated_at`; null = never hit,
 *   full) and the répit (`occupation_immune_until`).
 * - `movement.attack_mode`: `raid` or `occupy` for an attack on a city or a permanent outpost; null otherwise. Attacks
 *   already in flight keep null and resolve as raids.
 * - `battle.context` gains `revolt` and `liberation`.
 * - `report_occupation` and `report_occupation_sabotage`.
 * - `player_battle_record.cities_captured` becomes `occupations`, values kept (the counter of « Occupant »).
 *
 * The militia starts full: the boot data step `ensureMilitiaFull` writes each settlement's full value once
 * (`data_backfill` key `militia`), since migrations never import app code. No settlement is converted: the live alpha
 * holds no taken one. Self-contained on purpose.
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await db.schema
    .createTable('occupation')
    .addColumn('id', 'uuid', (col) => col.primaryKey().defaultTo(sql`gen_random_uuid()`))
    .addColumn('location_kind', 'text', (col) => col.notNull().check(sql`location_kind IN ('city', 'outpost')`))
    .addColumn('location_id', 'uuid', (col) => col.notNull())
    .addColumn('cell_id', 'uuid', (col) => col.notNull().references('cell.id').onDelete('cascade'))
    .addColumn('x', 'integer', (col) => col.notNull())
    .addColumn('y', 'integer', (col) => col.notNull())
    .addColumn('owner_player_id', 'uuid', (col) => col.notNull().references('player.id').onDelete('cascade'))
    .addColumn('occupier_player_id', 'uuid', (col) => col.notNull().references('player.id').onDelete('cascade'))
    .addColumn('started_at', 'timestamptz', (col) => col.notNull())
    .addColumn('resistance', 'double precision', (col) => col.notNull())
    .addColumn('resistance_at', 'timestamptz', (col) => col.notNull())
    .addColumn('policy', 'text', (col) => col.notNull().defaultTo('normal').check(sql`policy IN ('light', 'normal', 'heavy')`))
    .addColumn('combat_strategy', 'text', (col) => col.notNull())
    .addColumn('tribute_plastic', 'double precision', (col) => col.notNull().defaultTo(0))
    .addColumn('tribute_mushroom', 'double precision', (col) => col.notNull().defaultTo(0))
    .addColumn('tribute_plasma', 'double precision', (col) => col.notNull().defaultTo(0))
    .addColumn('tribute_water', 'double precision', (col) => col.notNull().defaultTo(0))
    .addColumn('tribute_hauled', 'double precision', (col) => col.notNull().defaultTo(0))
    .addColumn('sabotage_carry', 'double precision', (col) => col.notNull().defaultTo(0))
    .addColumn('sabotage_pending_json', 'jsonb', (col) => col.notNull().defaultTo(sql`'{}'::jsonb`))
    .addColumn('sabotage_reported_at', 'timestamptz', (col) => col.notNull())
    .addColumn('sabotage_reported_resistance', 'double precision', (col) => col.notNull())
    .addColumn('revolt_cooldown_until', 'timestamptz')
    .addColumn('start_battle_id', 'uuid')
    .addColumn('ended_at', 'timestamptz')
    .addColumn('end_reason', 'text', (col) => col.check(sql`end_reason IS NULL OR end_reason IN ('revolt', 'liberated', 'abandoned', 'withdrawn', 'garrison_destroyed', 'replaced')`))
    .execute()
  await sql`CREATE UNIQUE INDEX occupation_open_location_idx ON occupation (location_kind, location_id) WHERE ended_at IS NULL`.execute(db)
  await sql`CREATE INDEX occupation_open_cell_idx ON occupation (cell_id) WHERE ended_at IS NULL`.execute(db)
  await sql`CREATE INDEX occupation_occupier_idx ON occupation (occupier_player_id, ended_at)`.execute(db)
  await sql`CREATE INDEX occupation_owner_idx ON occupation (owner_player_id, ended_at)`.execute(db)

  for (const table of [
    'city',
    'outpost',
  ]) {
    await db.schema
      .alterTable(table)
      .addColumn('militia_count', 'integer', (col) => col.notNull().defaultTo(0))
      .addColumn('militia_updated_at', 'timestamptz')
      .addColumn('occupation_immune_until', 'timestamptz')
      .execute()
  }

  await db.schema
    .alterTable('movement')
    .addColumn('attack_mode', 'text', (col) => col.check(sql`attack_mode IS NULL OR attack_mode IN ('raid', 'occupy')`))
    .execute()

  await sql`ALTER TABLE battle DROP CONSTRAINT IF EXISTS battle_context_check`.execute(db)
  await sql`ALTER TABLE battle ADD CONSTRAINT battle_context_check CHECK (context IN ('attack', 'interception', 'ambush', 'revolt', 'liberation'))`.execute(db)

  await db.schema
    .createTable('report_occupation')
    .addColumn('report_id', 'uuid', (col) => col.primaryKey().references('report.id').onDelete('cascade'))
    .addColumn('occupation_id', 'uuid', (col) => col.notNull())
    .addColumn('metadata_json', 'jsonb', (col) => col.notNull())
    .execute()
  await db.schema
    .createTable('report_occupation_sabotage')
    .addColumn('report_id', 'uuid', (col) => col.primaryKey().references('report.id').onDelete('cascade'))
    .addColumn('occupation_id', 'uuid', (col) => col.notNull())
    .addColumn('metadata_json', 'jsonb', (col) => col.notNull())
    .execute()

  await sql`ALTER TABLE player_battle_record RENAME COLUMN cities_captured TO occupations`.execute(db)
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`ALTER TABLE player_battle_record RENAME COLUMN occupations TO cities_captured`.execute(db)

  // The reports and battles of this slice mean nothing to the code before it.
  await sql`DELETE FROM report WHERE type IN ('occupation', 'occupation_sabotage')`.execute(db)
  await sql`UPDATE player_battle_record SET biggest_battle_id = NULL, biggest_battle_value = 0
    WHERE biggest_battle_id IN (SELECT id FROM battle WHERE context IN ('revolt', 'liberation'))`.execute(db)
  await sql`DELETE FROM report WHERE id IN (
    SELECT report_battle.report_id FROM report_battle JOIN battle ON battle.id = report_battle.battle_id WHERE battle.context IN ('revolt', 'liberation')
  )`.execute(db)
  await sql`DELETE FROM battle WHERE context IN ('revolt', 'liberation')`.execute(db)
  await sql`DELETE FROM data_backfill WHERE key = 'militia'`.execute(db)
  await sql`DELETE FROM player_counter WHERE code = 'liberations'`.execute(db)
  await sql`DELETE FROM player_achievement WHERE code = 'liberator'`.execute(db)

  await db.schema.dropTable('report_occupation_sabotage').execute()
  await db.schema.dropTable('report_occupation').execute()

  await sql`ALTER TABLE battle DROP CONSTRAINT IF EXISTS battle_context_check`.execute(db)
  await sql`ALTER TABLE battle ADD CONSTRAINT battle_context_check CHECK (context IN ('attack', 'interception', 'ambush'))`.execute(db)

  await db.schema.alterTable('movement').dropColumn('attack_mode').execute()

  for (const table of [
    'city',
    'outpost',
  ]) {
    await db.schema
      .alterTable(table)
      .dropColumn('occupation_immune_until')
      .dropColumn('militia_updated_at')
      .dropColumn('militia_count')
      .execute()
  }

  // Garrisons stay where they stand: before this slice they are foreign troops stationed on the place.
  await db.schema.dropTable('occupation').execute()
}
