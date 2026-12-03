import {
  Kysely, sql
} from 'kysely'

/**
 * Slice 066: first steps. The tutorial state of each player (`pending` for new players; every player existing now is
 * `preexisting` and never gets it automatically) and the dock entries revealed to them, with the time each was first
 * opened. Revealed entries of existing players are backfilled at boot (`ensureDockBackfill`), as seen.
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await db.schema
    .alterTable('player')
    .addColumn('tutorial_state', 'text', (col) => col.notNull().defaultTo('pending')
      .check(sql`tutorial_state IN ('pending', 'completed', 'skipped', 'preexisting')`))
    .addColumn('tutorial_closed_at', 'timestamptz')
    .addColumn('tutorial_closed_step', 'smallint')
    .execute()

  await sql`UPDATE player SET tutorial_state = 'preexisting'`.execute(db)

  await db.schema
    .createTable('player_dock_entry')
    .addColumn('player_id', 'uuid', (col) => col.notNull().references('player.id').onDelete('cascade'))
    .addColumn('entry', 'text', (col) => col.notNull())
    .addColumn('revealed_at', 'timestamptz', (col) => col.notNull())
    .addColumn('seen_at', 'timestamptz')
    .addPrimaryKeyConstraint('player_dock_entry_pkey', [
      'player_id',
      'entry'
    ])
    .execute()
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await db.schema.dropTable('player_dock_entry').execute()
  await db.schema
    .alterTable('player')
    .dropColumn('tutorial_state')
    .dropColumn('tutorial_closed_at')
    .dropColumn('tutorial_closed_step')
    .execute()
}
