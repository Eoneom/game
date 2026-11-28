import {
  Kysely, sql
} from 'kysely'

/**
 * Slice 048: battle wreckage. `cell_wreckage` holds what is left on a cell (one row per cell, only while an amount is
 * above 0, no decay). `visible` / `world_event_id` are filled by world events only (slice 053, no foreign key until
 * its table exists). `wreckage_knowledge` is what each player last saw on a cell, and when. No backfill.
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await db.schema
    .createTable('cell_wreckage')
    .addColumn('cell_id', 'uuid', (col) => col.primaryKey().references('cell.id'))
    .addColumn('plastic', 'integer', (col) => col.notNull().defaultTo(0))
    .addColumn('mushroom', 'integer', (col) => col.notNull().defaultTo(0))
    .addColumn('plasma', 'integer', (col) => col.notNull().defaultTo(0))
    .addColumn('visible', 'boolean', (col) => col.notNull().defaultTo(false))
    .addColumn('world_event_id', 'uuid')
    .addColumn('updated_at', 'timestamptz', (col) => col.notNull().defaultTo(sql`now()`))
    .execute()

  await db.schema
    .createIndex('cell_wreckage_world_event_id_idx')
    .on('cell_wreckage')
    .column('world_event_id')
    .where(sql.ref('world_event_id'), 'is not', null)
    .execute()

  await db.schema
    .createTable('wreckage_knowledge')
    .addColumn('player_id', 'uuid', (col) => col.notNull().references('player.id').onDelete('cascade'))
    .addColumn('cell_id', 'uuid', (col) => col.notNull().references('cell.id'))
    .addColumn('plastic', 'integer', (col) => col.notNull())
    .addColumn('mushroom', 'integer', (col) => col.notNull())
    .addColumn('plasma', 'integer', (col) => col.notNull())
    .addColumn('seen_at', 'timestamptz', (col) => col.notNull())
    .addColumn('source', 'text', (col) => col.notNull())
    .addPrimaryKeyConstraint('wreckage_knowledge_pkey', [
      'player_id',
      'cell_id'
    ])
    .execute()

  await db.schema
    .createIndex('wreckage_knowledge_cell_id_idx')
    .on('wreckage_knowledge')
    .column('cell_id')
    .execute()
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await db.schema.dropTable('wreckage_knowledge').execute()
  await db.schema.dropTable('cell_wreckage').execute()
}
