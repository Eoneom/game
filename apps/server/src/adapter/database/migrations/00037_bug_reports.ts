import {
  Kysely, sql
} from 'kysely'

/**
 * Slice 063: bug reports from players, and letters from the game itself (`mail.sender_id` null, shown as « L'équipe
 * d'Eoneom »).
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await db.schema
    .createTable('bug_report')
    .addColumn('id', 'uuid', (col) => col.primaryKey().defaultTo(sql`gen_random_uuid()`))
    .addColumn('player_id', 'uuid', (col) => col.notNull().references('player.id').onDelete('cascade'))
    .addColumn('description', 'text', (col) => col.notNull())
    .addColumn('context', 'jsonb', (col) => col.notNull().defaultTo(sql`'{}'::jsonb`))
    .addColumn('status', 'text', (col) => col.notNull().defaultTo('open').check(sql`status IN ('open', 'closed')`))
    .addColumn('outcome', 'text')
    .addColumn('note', 'text')
    // The admin who closed it; kept as a plain reference when that player is deleted.
    .addColumn('closed_by', 'uuid', (col) => col.references('player.id').onDelete('set null'))
    .addColumn('closed_at', 'timestamptz')
    .addColumn('created_at', 'timestamptz', (col) => col.notNull())
    .execute()

  await db.schema
    .createIndex('bug_report_status_created_at_idx')
    .on('bug_report')
    .columns([
      'status',
      'created_at'
    ])
    .execute()

  await db.schema
    .alterTable('mail')
    .alterColumn('sender_id', (col) => col.dropNotNull())
    .execute()
}

/** Letters from the game are deleted: the column cannot go back to `NOT NULL` with them. */
export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`DELETE FROM mail WHERE sender_id IS NULL`.execute(db)
  await db.schema
    .alterTable('mail')
    .alterColumn('sender_id', (col) => col.setNotNull())
    .execute()
  await db.schema.dropTable('bug_report').execute()
}
