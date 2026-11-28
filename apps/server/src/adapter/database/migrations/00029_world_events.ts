import {
  Kysely, sql
} from 'kysely'

/**
 * Slice 053: world events.
 * - `world_event`: one row per world event (horde, environment, opportunity, story), its calendar and state.
 * - `world_event_participant`: per-player scores and sales of an event.
 * - `world_event_settings`: the single row holding the calendar anchor and the scheduler switch.
 * - `movement.world_event_id`: horde movements (foreign key, set null); `battle.world_event_id`: horde battles.
 * - `chat_message.author_id` nullable and `chat_message.kind` (`player` / `system`) for announcements.
 * - `report_world_event`, `report_caravan`: metadata of the two new report types.
 * The `world_event_id` columns of earlier slices (048 `cell_wreckage`, 049 `site` and `world_journal_entry`,
 * 052 `player_objective`) stay plain uuid columns without a foreign key.
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await db.schema
    .createTable('world_event')
    .addColumn('id', 'uuid', (col) => col.primaryKey().defaultTo(sql`gen_random_uuid()`))
    .addColumn('kind', 'text', (col) => col.notNull())
    .addColumn('code', 'text', (col) => col.notNull())
    .addColumn('status', 'text', (col) => col.notNull())
    .addColumn('source', 'text', (col) => col.notNull())
    .addColumn('announce_at', 'timestamptz', (col) => col.notNull())
    .addColumn('starts_at', 'timestamptz', (col) => col.notNull())
    .addColumn('ends_at', 'timestamptz', (col) => col.notNull())
    .addColumn('finished_at', 'timestamptz')
    .addColumn('region_x', 'integer')
    .addColumn('region_y', 'integer')
    .addColumn('region_radius', 'integer')
    .addColumn('point_x', 'integer')
    .addColumn('point_y', 'integer')
    .addColumn('params_json', 'jsonb', (col) => col.notNull().defaultTo(sql`'{}'::jsonb`))
    .addColumn('state_json', 'jsonb', (col) => col.notNull().defaultTo(sql`'{}'::jsonb`))
    .addColumn('created_by_player_id', 'uuid')
    .addColumn('created_at', 'timestamptz', (col) => col.notNull().defaultTo(sql`now()`))
    .execute()
  await db.schema
    .createIndex('world_event_status_starts_idx')
    .on('world_event')
    .columns([
      'status',
      'starts_at',
    ])
    .execute()
  await sql`CREATE UNIQUE INDEX world_event_story_code_idx ON world_event (code) WHERE kind = 'story'`.execute(db)

  await db.schema
    .createTable('world_event_participant')
    .addColumn('world_event_id', 'uuid', (col) => col.notNull().references('world_event.id').onDelete('cascade'))
    .addColumn('player_id', 'uuid', (col) => col.notNull().references('player.id').onDelete('cascade'))
    .addColumn('score', 'bigint', (col) => col.notNull().defaultTo(0))
    .addColumn('horde_value_destroyed', 'bigint', (col) => col.notNull().defaultTo(0))
    .addColumn('waves_held', 'integer', (col) => col.notNull().defaultTo(0))
    .addColumn('waves_lost', 'integer', (col) => col.notNull().defaultTo(0))
    .addColumn('lots_sold', 'integer', (col) => col.notNull().defaultTo(0))
    .addColumn('rewarded_at', 'timestamptz')
    .addPrimaryKeyConstraint('world_event_participant_pkey', [
      'world_event_id',
      'player_id',
    ])
    .execute()
  await sql`CREATE INDEX world_event_participant_score_idx ON world_event_participant (world_event_id, score DESC)`.execute(db)

  await db.schema
    .createTable('world_event_settings')
    .addColumn('id', 'integer', (col) => col.primaryKey())
    .addColumn('anchor_at', 'timestamptz', (col) => col.notNull())
    .addColumn('scheduler_enabled', 'boolean', (col) => col.notNull().defaultTo(true))
    .execute()
  await sql`INSERT INTO world_event_settings (id, anchor_at, scheduler_enabled) VALUES (1, now(), true)`.execute(db)

  await db.schema
    .alterTable('movement')
    .addColumn('world_event_id', 'uuid', (col) => col.references('world_event.id').onDelete('set null'))
    .execute()
  await sql`CREATE INDEX movement_world_event_idx ON movement (world_event_id) WHERE world_event_id IS NOT NULL`.execute(db)

  await db.schema
    .alterTable('battle')
    .addColumn('world_event_id', 'uuid')
    .execute()

  await db.schema
    .alterTable('chat_message')
    .alterColumn('author_id', (col) => col.dropNotNull())
    .execute()
  await db.schema
    .alterTable('chat_message')
    .addColumn('kind', 'text', (col) => col.notNull().defaultTo('player'))
    .execute()

  await db.schema
    .createTable('report_world_event')
    .addColumn('report_id', 'uuid', (col) => col.primaryKey().references('report.id').onDelete('cascade'))
    .addColumn('world_event_id', 'uuid', (col) => col.notNull())
    .addColumn('metadata_json', 'jsonb', (col) => col.notNull())
    .execute()

  await db.schema
    .createTable('report_caravan')
    .addColumn('report_id', 'uuid', (col) => col.primaryKey().references('report.id').onDelete('cascade'))
    .addColumn('world_event_id', 'uuid')
    .addColumn('resource', 'text', (col) => col.notNull())
    .addColumn('lots_sold', 'integer', (col) => col.notNull())
    .addColumn('price', 'integer', (col) => col.notNull())
    .addColumn('water', 'integer', (col) => col.notNull())
    .addColumn('unsold_lots', 'integer', (col) => col.notNull())
    .execute()
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await db.schema.dropTable('report_caravan').execute()
  await db.schema.dropTable('report_world_event').execute()
  // Announcements have no author: they cannot survive the not-null constraint.
  await sql`DELETE FROM chat_message WHERE author_id IS NULL`.execute(db)
  await db.schema
    .alterTable('chat_message')
    .dropColumn('kind')
    .execute()
  await db.schema
    .alterTable('chat_message')
    .alterColumn('author_id', (col) => col.setNotNull())
    .execute()
  await db.schema
    .alterTable('battle')
    .dropColumn('world_event_id')
    .execute()
  // Horde troops and movements belong to world events: they go with them.
  await sql`DELETE FROM troop WHERE movement_id IN (SELECT id FROM movement WHERE world_event_id IS NOT NULL)`.execute(db)
  await sql`DELETE FROM movement WHERE world_event_id IS NOT NULL`.execute(db)
  await db.schema
    .alterTable('movement')
    .dropColumn('world_event_id')
    .execute()
  // Caravan movements and reports have no meaning before this slice.
  await sql`DELETE FROM troop WHERE movement_id IN (SELECT id FROM movement WHERE action = 'caravan')`.execute(db)
  await sql`DELETE FROM movement WHERE action = 'caravan'`.execute(db)
  await sql`DELETE FROM report WHERE type IN ('world_event', 'caravan')`.execute(db)
  await db.schema.dropTable('world_event_settings').execute()
  await db.schema.dropTable('world_event_participant').execute()
  await db.schema.dropTable('world_event').execute()
}
