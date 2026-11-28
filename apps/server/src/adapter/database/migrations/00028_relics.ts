import {
  Kysely, sql
} from 'kysely'

/**
 * Slice 050: relics.
 * - `relic_copy`: the 3 copies of each relic, created at boot (`ensureRelicCopies`), with their state and holder.
 * - `relic_effect`: active powers running for a duration; `relic_study`: studies and awakenings in a Reliquaire.
 * - `relic_knowledge`, `relic_seen`: what each player knows (kept forever); `relic_world_trigger`: fired world powers.
 * - `report_relic`: metadata of `relic` reports.
 * - `movement.concealed`: attacks hidden by « Nuit sans étoiles ».
 * - `site.consolation_at`: the one-time consolation of an empty dig site (slice 049 follow-up).
 * - Level-0 `reliquary` building rows for existing cities.
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await db.schema
    .createTable('relic_copy')
    .addColumn('id', 'uuid', (col) => col.primaryKey().defaultTo(sql`gen_random_uuid()`))
    .addColumn('relic_code', 'text', (col) => col.notNull())
    .addColumn('copy_index', 'smallint', (col) => col.notNull())
    .addColumn('state', 'text', (col) => col.notNull())
    .addColumn('dormant', 'boolean', (col) => col.notNull().defaultTo(false))
    .addColumn('player_id', 'uuid', (col) => col.references('player.id').onDelete('set null'))
    .addColumn('city_id', 'uuid', (col) => col.references('city.id').onDelete('set null'))
    .addColumn('acquired_at', 'timestamptz')
    .addColumn('acquired_via', 'text')
    .addColumn('cooldowns_json', 'jsonb', (col) => col.notNull().defaultTo(sql`'{}'::jsonb`))
    .addColumn('last_transfer_at', 'timestamptz')
    .addColumn('rebuild_finishes_at', 'timestamptz')
    .addColumn('rebuild_cost_json', 'jsonb')
    .addColumn('transit_from_city_id', 'uuid')
    .addColumn('transit_to_city_id', 'uuid')
    .addColumn('transit_arrive_at', 'timestamptz')
    .addUniqueConstraint('relic_copy_code_index_key', [
      'relic_code',
      'copy_index',
    ])
    .execute()
  await db.schema.createIndex('relic_copy_player_idx').on('relic_copy').column('player_id').execute()
  await db.schema.createIndex('relic_copy_city_idx').on('relic_copy').column('city_id').execute()

  await db.schema
    .createTable('relic_effect')
    .addColumn('id', 'uuid', (col) => col.primaryKey().defaultTo(sql`gen_random_uuid()`))
    .addColumn('copy_id', 'uuid', (col) => col.notNull().references('relic_copy.id').onDelete('cascade'))
    .addColumn('power_id', 'text', (col) => col.notNull())
    .addColumn('player_id', 'uuid', (col) => col.notNull())
    .addColumn('city_id', 'uuid', (col) => col.notNull())
    .addColumn('target_x', 'integer')
    .addColumn('target_y', 'integer')
    .addColumn('started_at', 'timestamptz', (col) => col.notNull())
    .addColumn('ends_at', 'timestamptz', (col) => col.notNull())
    .execute()
  await db.schema
    .createIndex('relic_effect_city_ends_idx')
    .on('relic_effect')
    .columns([
      'city_id',
      'ends_at',
    ])
    .execute()
  await db.schema
    .createIndex('relic_effect_player_ends_idx')
    .on('relic_effect')
    .columns([
      'player_id',
      'ends_at',
    ])
    .execute()

  await db.schema
    .createTable('relic_knowledge')
    .addColumn('player_id', 'uuid', (col) => col.notNull().references('player.id').onDelete('cascade'))
    .addColumn('relic_code', 'text', (col) => col.notNull())
    .addColumn('power_id', 'text', (col) => col.notNull())
    .addColumn('revealed_at', 'timestamptz', (col) => col.notNull())
    .addColumn('source', 'text', (col) => col.notNull())
    .addPrimaryKeyConstraint('relic_knowledge_pkey', [
      'player_id',
      'relic_code',
      'power_id',
    ])
    .execute()

  await db.schema
    .createTable('relic_seen')
    .addColumn('player_id', 'uuid', (col) => col.notNull().references('player.id').onDelete('cascade'))
    .addColumn('relic_code', 'text', (col) => col.notNull())
    .addColumn('seen_at', 'timestamptz', (col) => col.notNull())
    .addPrimaryKeyConstraint('relic_seen_pkey', [
      'player_id',
      'relic_code',
    ])
    .execute()

  await db.schema
    .createTable('relic_study')
    .addColumn('id', 'uuid', (col) => col.primaryKey().defaultTo(sql`gen_random_uuid()`))
    .addColumn('copy_id', 'uuid', (col) => col.notNull().references('relic_copy.id').onDelete('cascade'))
    .addColumn('city_id', 'uuid', (col) => col.notNull().unique())
    .addColumn('player_id', 'uuid', (col) => col.notNull())
    .addColumn('kind', 'text', (col) => col.notNull())
    .addColumn('cost_json', 'jsonb', (col) => col.notNull())
    .addColumn('started_at', 'timestamptz', (col) => col.notNull())
    .addColumn('finishes_at', 'timestamptz', (col) => col.notNull())
    .execute()

  await db.schema
    .createTable('relic_world_trigger')
    .addColumn('copy_id', 'uuid', (col) => col.notNull())
    .addColumn('power_id', 'text', (col) => col.notNull())
    .addColumn('player_id', 'uuid', (col) => col.notNull())
    .addColumn('fired_at', 'timestamptz', (col) => col.notNull())
    .addPrimaryKeyConstraint('relic_world_trigger_pkey', [
      'copy_id',
      'power_id',
      'player_id',
    ])
    .execute()

  await db.schema
    .createTable('report_relic')
    .addColumn('report_id', 'uuid', (col) => col.primaryKey().references('report.id').onDelete('cascade'))
    .addColumn('relic_code', 'text', (col) => col.notNull())
    .addColumn('copy_id', 'uuid', (col) => col.notNull())
    .addColumn('metadata_json', 'jsonb', (col) => col.notNull())
    .execute()

  await db.schema
    .alterTable('movement')
    .addColumn('concealed', 'boolean', (col) => col.notNull().defaultTo(false))
    .execute()

  await db.schema
    .alterTable('site')
    .addColumn('consolation_at', 'timestamptz')
    .execute()

  await sql`
    INSERT INTO building (city_id, code, level)
    SELECT c.id, 'reliquary', 0
    FROM city c
    WHERE NOT EXISTS (
      SELECT 1 FROM building b
      WHERE b.city_id = c.id AND b.code = 'reliquary'
    )
  `.execute(db)
}

export async function down(db: Kysely<unknown>): Promise<void> {
  // The Reliquaire does not exist before this slice: its rows and queued upgrades go with it.
  await sql`DELETE FROM building_upgrade_queue WHERE building_code = 'reliquary'`.execute(db)
  await sql`DELETE FROM building WHERE code = 'reliquary'`.execute(db)
  await db.schema
    .alterTable('site')
    .dropColumn('consolation_at')
    .execute()
  await db.schema
    .alterTable('movement')
    .dropColumn('concealed')
    .execute()
  await db.schema.dropTable('report_relic').execute()
  await db.schema.dropTable('relic_world_trigger').execute()
  await db.schema.dropTable('relic_study').execute()
  await db.schema.dropTable('relic_seen').execute()
  await db.schema.dropTable('relic_knowledge').execute()
  await db.schema.dropTable('relic_effect').execute()
  await db.schema.dropTable('relic_copy').execute()
}
