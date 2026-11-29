import { Kysely } from 'kysely'

/**
 * Slice 059: Journal discovery.
 * - `player.journal_opened_at`: when the opening page « Le carnet » was shown (once per player, any device).
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await db.schema
    .alterTable('player')
    .addColumn('journal_opened_at', 'timestamptz')
    .execute()
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await db.schema.alterTable('player').dropColumn('journal_opened_at').execute()
}
