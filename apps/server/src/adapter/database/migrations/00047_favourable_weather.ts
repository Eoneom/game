import {
  Kysely, sql
} from 'kysely'

/**
 * Slice 076: favourable weather and seeding.
 * - `world_event_clearing`: the Trouées opened by an Ensemencement in a storm or a mist.
 * - `world_event_settings.code_anchors_json`: per-code anchors, so the three Embellies are planned from the deploy
 *   (first ones 1, 2 and 3 game days later) instead of from the weeks-old world anchor.
 * - A level-0 `radiation_dome` row for every city and a level-0 `meteorology` row for every player (as `00045` and
 *   `00013`). `building.code` and `technology.code` are free text, so no enum changes.
 */
const RADIATION_DOME_CODE = 'radiation_dome'
const METEOROLOGY_CODE = 'meteorology'
const EMBELLIE_CODES = [
  'fertile_rain',
  'clear_sky',
  'tailwind',
]

export async function up(db: Kysely<unknown>): Promise<void> {
  await db.schema
    .createTable('world_event_clearing')
    .addColumn('id', 'uuid', (col) => col.primaryKey().defaultTo(sql`gen_random_uuid()`))
    .addColumn('world_event_id', 'uuid', (col) => col.notNull().references('world_event.id').onDelete('cascade'))
    .addColumn('player_id', 'uuid', (col) => col.notNull().references('player.id').onDelete('cascade'))
    .addColumn('launch_city_id', 'uuid', (col) => col.references('city.id').onDelete('set null'))
    .addColumn('target_kind', 'text', (col) => col.notNull())
    .addColumn('target_id', 'uuid', (col) => col.notNull())
    .addColumn('center_x', 'integer', (col) => col.notNull())
    .addColumn('center_y', 'integer', (col) => col.notNull())
    .addColumn('radius', 'smallint', (col) => col.notNull())
    .addColumn('starts_at', 'timestamptz', (col) => col.notNull())
    .addColumn('ends_at', 'timestamptz', (col) => col.notNull())
    .addColumn('cost_json', 'jsonb', (col) => col.notNull())
    .addColumn('end_notified_at', 'timestamptz')
    .addColumn('refunded_at', 'timestamptz')
    .addColumn('created_at', 'timestamptz', (col) => col.notNull().defaultTo(sql`now()`))
    .addUniqueConstraint('world_event_clearing_target_unique', [
      'world_event_id',
      'target_kind',
      'target_id',
    ])
    .execute()
  await db.schema
    .createIndex('world_event_clearing_event_player_idx')
    .on('world_event_clearing')
    .columns([
      'world_event_id',
      'player_id',
    ])
    .execute()
  await sql`CREATE INDEX world_event_clearing_open_idx ON world_event_clearing (ends_at) WHERE end_notified_at IS NULL`.execute(db)

  await sql`ALTER TABLE world_event_settings ADD COLUMN code_anchors_json jsonb NOT NULL DEFAULT '{}'::jsonb`.execute(db)
  await sql`
    UPDATE world_event_settings
    SET code_anchors_json = code_anchors_json || jsonb_build_object(
      'fertile_rain', (extract(epoch FROM now()) * 1000)::bigint,
      'clear_sky', (extract(epoch FROM now()) * 1000)::bigint,
      'tailwind', (extract(epoch FROM now()) * 1000)::bigint
    )
  `.execute(db)

  await sql`
    INSERT INTO building (city_id, code, level)
    SELECT c.id, ${RADIATION_DOME_CODE}, 0
    FROM city c
    WHERE NOT EXISTS (
      SELECT 1 FROM building b
      WHERE b.city_id = c.id AND b.code = ${RADIATION_DOME_CODE}
    )
  `.execute(db)
  await sql`
    INSERT INTO technology (player_id, code, level)
    SELECT p.id, ${METEOROLOGY_CODE}, 0
    FROM player p
    WHERE NOT EXISTS (
      SELECT 1 FROM technology t
      WHERE t.player_id = p.id AND t.code = ${METEOROLOGY_CODE}
    )
  `.execute(db)
}

export async function down(db: Kysely<unknown>): Promise<void> {
  // A rollback for before anyone builds, researches or seeds (as `00045`): a running level's finish job would fail on
  // the missing row. The older code never reads the new codes: their pending rows are cancelled.
  await sql`DELETE FROM building_upgrade_queue WHERE building_code = ${RADIATION_DOME_CODE}`.execute(db)
  await sql`DELETE FROM technology_research_queue WHERE technology_code = ${METEOROLOGY_CODE}`.execute(db)
  await sql`DELETE FROM building WHERE code = ${RADIATION_DOME_CODE}`.execute(db)
  await sql`DELETE FROM technology WHERE code = ${METEOROLOGY_CODE}`.execute(db)
  await sql`DELETE FROM player_counter WHERE code = 'clearings_launched'`.execute(db)
  await sql`DELETE FROM player_achievement WHERE code = 'rainmaker'`.execute(db)
  await sql`
    DELETE FROM report
    WHERE id IN (SELECT report_id FROM report_world_event WHERE metadata_json->>'kind' = 'clearing')
  `.execute(db)
  await sql`
    UPDATE world_event
    SET status = 'cancelled', finished_at = COALESCE(finished_at, now())
    WHERE code IN (${sql.join(EMBELLIE_CODES)}) AND status IN ('scheduled', 'announced', 'active')
  `.execute(db)
  await sql`ALTER TABLE world_event_settings DROP COLUMN code_anchors_json`.execute(db)
  await db.schema.dropTable('world_event_clearing').execute()
}
