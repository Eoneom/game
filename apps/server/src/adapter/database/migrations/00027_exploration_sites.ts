import {
  Kysely, sql
} from 'kysely'

/**
 * Slice 049: exploration sites, site events and the Journal.
 * - `site`: public sites (shared, depleting), private `trace` / `dig` sites of one player, `surfacing` sites (050).
 * - `site_visit`: one visit per player per public site.
 * - `site_event`: the event drawn when an expedition arrives (pending until a choice or the 6 h timeout).
 * - `journal_fragment`, `chain_progress`, `world_journal_entry`: the Journal.
 * - `report_expedition`: metadata of `expedition` reports.
 * - `movement.site_id` / `site_stance` / `site_event_id`: the expedition fields (no foreign keys: sites may vanish in flight).
 * `world_event_id` columns have no foreign key: slice 053's table comes later.
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await db.schema
    .createTable('site')
    .addColumn('id', 'uuid', (col) => col.primaryKey().defaultTo(sql`gen_random_uuid()`))
    .addColumn('kind', 'text', (col) => col.notNull())
    .addColumn('type', 'text', (col) => col.notNull())
    .addColumn('cell_id', 'uuid', (col) => col.notNull().references('cell.id'))
    .addColumn('x', 'integer', (col) => col.notNull())
    .addColumn('y', 'integer', (col) => col.notNull())
    .addColumn('tier', 'smallint')
    .addColumn('visits_left', 'smallint')
    .addColumn('owner_player_id', 'uuid', (col) => col.references('player.id').onDelete('cascade'))
    .addColumn('chain_id', 'text')
    .addColumn('chain_step', 'smallint')
    .addColumn('relic_code', 'text')
    .addColumn('world_event_id', 'uuid')
    .addColumn('spawned_at', 'timestamptz', (col) => col.notNull().defaultTo(sql`now()`))
    .addColumn('expires_at', 'timestamptz')
    .addColumn('depleted_at', 'timestamptz')
    .execute()

  await db.schema
    .createIndex('site_xy_idx')
    .on('site')
    .columns([
      'x',
      'y',
    ])
    .execute()

  await sql`CREATE INDEX site_public_active_idx ON site (spawned_at) WHERE kind = 'public' AND depleted_at IS NULL`.execute(db)
  await sql`CREATE UNIQUE INDEX site_private_chain_idx ON site (owner_player_id, chain_id) WHERE kind <> 'public'`.execute(db)

  await db.schema
    .createTable('site_visit')
    .addColumn('site_id', 'uuid', (col) => col.notNull().references('site.id').onDelete('cascade'))
    .addColumn('player_id', 'uuid', (col) => col.notNull())
    .addColumn('visited_at', 'timestamptz', (col) => col.notNull().defaultTo(sql`now()`))
    .addPrimaryKeyConstraint('site_visit_pkey', [
      'site_id',
      'player_id',
    ])
    .execute()

  await db.schema
    .createTable('site_event')
    .addColumn('id', 'uuid', (col) => col.primaryKey().defaultTo(sql`gen_random_uuid()`))
    .addColumn('player_id', 'uuid', (col) => col.notNull())
    .addColumn('site_id', 'uuid', (col) => col.references('site.id').onDelete('set null'))
    .addColumn('site_snapshot_json', 'jsonb', (col) => col.notNull())
    .addColumn('movement_id', 'uuid')
    .addColumn('event_id', 'text', (col) => col.notNull())
    .addColumn('seed', 'bigint', (col) => col.notNull())
    .addColumn('profile_json', 'jsonb', (col) => col.notNull())
    .addColumn('status', 'text', (col) => col.notNull())
    .addColumn('default_choice_id', 'text', (col) => col.notNull())
    .addColumn('choice_id', 'text')
    .addColumn('choice_by', 'text')
    .addColumn('outcome_json', 'jsonb')
    .addColumn('created_at', 'timestamptz', (col) => col.notNull().defaultTo(sql`now()`))
    .addColumn('expires_at', 'timestamptz', (col) => col.notNull())
    .addColumn('resolved_at', 'timestamptz')
    .execute()

  await db.schema
    .createIndex('site_event_player_status_idx')
    .on('site_event')
    .columns([
      'player_id',
      'status',
    ])
    .execute()

  await db.schema
    .createTable('journal_fragment')
    .addColumn('player_id', 'uuid', (col) => col.notNull().references('player.id').onDelete('cascade'))
    .addColumn('fragment_id', 'text', (col) => col.notNull())
    .addColumn('arc', 'text', (col) => col.notNull())
    .addColumn('title', 'text', (col) => col.notNull())
    .addColumn('rendered_text', 'text', (col) => col.notNull())
    .addColumn('site_event_id', 'uuid')
    .addColumn('acquired_at', 'timestamptz', (col) => col.notNull())
    .addColumn('read_at', 'timestamptz')
    .addPrimaryKeyConstraint('journal_fragment_pkey', [
      'player_id',
      'fragment_id',
    ])
    .execute()

  await db.schema
    .createTable('chain_progress')
    .addColumn('player_id', 'uuid', (col) => col.notNull().references('player.id').onDelete('cascade'))
    .addColumn('chain_id', 'text', (col) => col.notNull())
    .addColumn('step', 'smallint', (col) => col.notNull())
    .addColumn('status', 'text', (col) => col.notNull())
    .addColumn('started_at', 'timestamptz', (col) => col.notNull())
    .addColumn('completed_at', 'timestamptz')
    .addPrimaryKeyConstraint('chain_progress_pkey', [
      'player_id',
      'chain_id',
    ])
    .execute()

  await db.schema
    .createTable('world_journal_entry')
    .addColumn('entry_code', 'text', (col) => col.primaryKey())
    .addColumn('world_event_id', 'uuid')
    .addColumn('unlocked_at', 'timestamptz', (col) => col.notNull())
    .execute()

  await db.schema
    .createTable('report_expedition')
    .addColumn('report_id', 'uuid', (col) => col.primaryKey().references('report.id').onDelete('cascade'))
    .addColumn('site_event_id', 'uuid', (col) => col.notNull())
    .addColumn('metadata_json', 'jsonb', (col) => col.notNull())
    .execute()

  await db.schema
    .alterTable('movement')
    .addColumn('site_id', 'uuid')
    .addColumn('site_stance', 'text')
    .addColumn('site_event_id', 'uuid')
    .execute()
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await db.schema
    .alterTable('movement')
    .dropColumn('site_event_id')
    .dropColumn('site_stance')
    .dropColumn('site_id')
    .execute()
  await db.schema.dropTable('report_expedition').execute()
  await db.schema.dropTable('world_journal_entry').execute()
  await db.schema.dropTable('chain_progress').execute()
  await db.schema.dropTable('journal_fragment').execute()
  await db.schema.dropTable('site_event').execute()
  await db.schema.dropTable('site_visit').execute()
  await db.schema.dropTable('site').execute()
}
