import {
  Kysely, sql
} from 'kysely'

/**
 * Slice 060: terraforming.
 * - `cell_improvement`: the bonus a cell carries per resource (plastic, mushroom, water, solar), kept with the cell
 *   whoever settles on it; effective coefficient = `min(3.5, base + bonus)`.
 * - `terraform_project`: the running project of a city (one per city).
 * - `terraform_work`: the improvement order of an outpost (one per outpost): its convoy, then its work on site.
 * - `report_terraform`: metadata of the new `terraform` report.
 * - Level-0 `terraforming_station` building rows for existing cities.
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await db.schema
    .createTable('cell_improvement')
    .addColumn('cell_id', 'uuid', (col) => col.notNull().references('cell.id').onDelete('cascade'))
    .addColumn('resource', 'text', (col) => col.notNull())
    .addColumn('bonus', sql`numeric(3, 2)`, (col) => col.notNull().defaultTo(0))
    .addColumn('updated_at', 'timestamptz', (col) => col.notNull().defaultTo(sql`now()`))
    .addPrimaryKeyConstraint('cell_improvement_pkey', [
      'cell_id',
      'resource',
    ])
    .execute()

  await db.schema
    .createTable('terraform_project')
    .addColumn('id', 'uuid', (col) => col.primaryKey().defaultTo(sql`gen_random_uuid()`))
    .addColumn('city_id', 'uuid', (col) => col.notNull().unique().references('city.id').onDelete('cascade'))
    .addColumn('track', 'text', (col) => col.notNull())
    .addColumn('tier', 'text', (col) => col.notNull())
    .addColumn('started_at', 'timestamptz', (col) => col.notNull())
    .addColumn('finish_at', 'timestamptz', (col) => col.notNull())
    .execute()

  await db.schema
    .createTable('terraform_work')
    .addColumn('id', 'uuid', (col) => col.primaryKey().defaultTo(sql`gen_random_uuid()`))
    .addColumn('outpost_id', 'uuid', (col) => col.notNull().unique().references('outpost.id').onDelete('cascade'))
    .addColumn('player_id', 'uuid', (col) => col.notNull().references('player.id').onDelete('cascade'))
    .addColumn('source_city_id', 'uuid', (col) => col.references('city.id').onDelete('set null'))
    .addColumn('type', 'text', (col) => col.notNull())
    .addColumn('tier', 'text', (col) => col.notNull())
    .addColumn('movement_id', 'uuid', (col) => col.references('movement.id').onDelete('set null'))
    .addColumn('duration_ms', 'integer', (col) => col.notNull())
    .addColumn('started_at', 'timestamptz')
    .addColumn('finish_at', 'timestamptz')
    .addColumn('remaining_ms', 'integer')
    .addColumn('status', 'text', (col) => col.notNull())
    .execute()
  await db.schema.createIndex('terraform_work_movement_idx').on('terraform_work').column('movement_id').execute()

  await db.schema
    .createTable('report_terraform')
    .addColumn('report_id', 'uuid', (col) => col.primaryKey().references('report.id').onDelete('cascade'))
    .addColumn('metadata_json', 'jsonb', (col) => col.notNull())
    .execute()

  await sql`
    INSERT INTO building (city_id, code, level)
    SELECT c.id, 'terraforming_station', 0
    FROM city c
    WHERE NOT EXISTS (
      SELECT 1 FROM building b
      WHERE b.city_id = c.id AND b.code = 'terraforming_station'
    )
  `.execute(db)
}

export async function down(db: Kysely<unknown>): Promise<void> {
  // The station does not exist before this slice: its rows and queued upgrades go with it.
  await sql`DELETE FROM building_upgrade_queue WHERE building_code = 'terraforming_station'`.execute(db)
  await sql`DELETE FROM building WHERE code = 'terraforming_station'`.execute(db)
  await db.schema.dropTable('report_terraform').execute()
  await db.schema.dropIndex('terraform_work_movement_idx').execute()
  await db.schema.dropTable('terraform_work').execute()
  await db.schema.dropTable('terraform_project').execute()
  await db.schema.dropTable('cell_improvement').execute()
}
