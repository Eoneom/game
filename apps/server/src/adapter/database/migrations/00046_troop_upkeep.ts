import {
  Kysely, sql
} from 'kysely'

/**
 * Slice 077: troop upkeep.
 * - `player_upkeep`: one row per Player, charged from 72 real hours after this migration (display-only grace).
 * - A level-0 `refectory` row for every city, and level-0 `rationing` / `field_rations` rows for every Player
 *   (`building.code` and `technology.code` are free text).
 * - `report_upkeep` for the four `upkeep` report kinds.
 * No app code is imported (the Letter of the rollout is the boot data step `troop_upkeep_letter`).
 */
const REFECTORY_CODE = 'refectory'
const TECHNOLOGY_CODES = [
  'rationing',
  'field_rations',
]

export async function up(db: Kysely<unknown>): Promise<void> {
  await db.schema
    .createTable('player_upkeep')
    .addColumn('player_id', 'uuid', (col) => col.primaryKey().references('player.id').onDelete('cascade'))
    .addColumn('charge_from', 'timestamptz', (col) => col.notNull())
    .addColumn('charged_at', 'timestamptz', (col) => col.notNull())
    .addColumn('carry', 'double precision', (col) => col.notNull().defaultTo(0))
    .addColumn('rate_per_hour', 'double precision', (col) => col.notNull().defaultTo(0))
    .addColumn('raw_rate_per_hour', 'double precision', (col) => col.notNull().defaultTo(0))
    .addColumn('en_ville_per_hour', 'double precision', (col) => col.notNull().defaultTo(0))
    .addColumn('en_campagne_per_hour', 'double precision', (col) => col.notNull().defaultTo(0))
    .addColumn('mushroom_production_per_hour', 'double precision', (col) => col.notNull().defaultTo(0))
    .addColumn('hour_started_at', 'timestamptz', (col) => col.notNull())
    .addColumn('hour_owed', 'double precision', (col) => col.notNull().defaultTo(0))
    .addColumn('hour_paid', 'double precision', (col) => col.notNull().defaultTo(0))
    .addColumn('shortage_since', 'timestamptz')
    .addColumn('low_reserves_warned', 'boolean', (col) => col.notNull().defaultTo(false))
    .addColumn('desertion_carry', 'double precision', (col) => col.notNull().defaultTo(0))
    .addColumn('desertion_pending_json', 'jsonb', (col) => col.notNull().defaultTo(sql`'{}'::jsonb`))
    .addColumn('desertion_reported_at', 'timestamptz')
    .execute()

  await sql`
    INSERT INTO player_upkeep (player_id, charge_from, charged_at, hour_started_at)
    SELECT p.id, now() + interval '72 hours', now(), now()
    FROM player p
    ON CONFLICT (player_id) DO NOTHING
  `.execute(db)

  await sql`
    INSERT INTO building (city_id, code, level)
    SELECT c.id, ${REFECTORY_CODE}, 0
    FROM city c
    WHERE NOT EXISTS (
      SELECT 1 FROM building b
      WHERE b.city_id = c.id AND b.code = ${REFECTORY_CODE}
    )
  `.execute(db)

  await sql`
    INSERT INTO technology (player_id, code, level)
    SELECT p.id, codes.code, 0
    FROM player p
    CROSS JOIN (VALUES ('rationing'), ('field_rations')) AS codes(code)
    WHERE NOT EXISTS (SELECT 1 FROM technology t WHERE t.player_id = p.id AND t.code = codes.code)
  `.execute(db)

  await db.schema
    .createTable('report_upkeep')
    .addColumn('report_id', 'uuid', (col) => col.primaryKey().references('report.id').onDelete('cascade'))
    .addColumn('metadata_json', 'jsonb', (col) => col.notNull())
    .execute()
}

export async function down(db: Kysely<unknown>): Promise<void> {
  // The reports of this slice mean nothing to the code before it.
  await sql`DELETE FROM report WHERE type = 'upkeep'`.execute(db)
  await db.schema.dropTable('report_upkeep').execute()

  // Waiting rows name the code, not the row: `down` is a rollback for before anyone builds or researches them.
  await sql`DELETE FROM building_upgrade_queue WHERE building_code = ${REFECTORY_CODE}`.execute(db)
  await sql`DELETE FROM building WHERE code = ${REFECTORY_CODE}`.execute(db)
  await sql`DELETE FROM technology_research_queue WHERE technology_code IN (${sql.join(TECHNOLOGY_CODES)})`.execute(db)
  await sql`DELETE FROM technology WHERE code IN (${sql.join(TECHNOLOGY_CODES)})`.execute(db)

  await sql`DELETE FROM data_backfill WHERE key = 'troop_upkeep_letter'`.execute(db)
  await db.schema.dropTable('player_upkeep').execute()
}
