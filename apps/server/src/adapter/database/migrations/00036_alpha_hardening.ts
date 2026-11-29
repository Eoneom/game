import {
  Kysely, sql
} from 'kysely'

/**
 * Slice 062: alpha hardening. Players get a password (`player.password_hash`, scrypt string, null = cannot log in) and
 * sessions keep only the SHA-256 hash of their token with absolute (`expires_at`) and idle (`last_action_at`) expiry.
 * Every existing session is deleted: everyone logs in again.
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await db.schema
    .alterTable('player')
    .addColumn('password_hash', 'text')
    .execute()

  await sql`DELETE FROM auth`.execute(db)

  await db.schema
    .alterTable('auth')
    .dropColumn('token')
    .addColumn('token_hash', 'text', (col) => col.notNull())
    .addColumn('created_at', 'timestamptz', (col) => col.notNull().defaultTo(sql`now()`))
    .addColumn('expires_at', 'timestamptz', (col) => col.notNull())
    .execute()

  await db.schema
    .createIndex('auth_token_hash_unique')
    .on('auth')
    .column('token_hash')
    .unique()
    .execute()

  await db.schema
    .createIndex('auth_player_id_index')
    .on('auth')
    .column('player_id')
    .execute()
}

/** Sessions are deleted again (their raw token is gone); passwords are dropped. */
export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`DELETE FROM auth`.execute(db)
  await db.schema.dropIndex('auth_player_id_index').execute()
  await db.schema.dropIndex('auth_token_hash_unique').execute()
  await db.schema
    .alterTable('auth')
    .dropColumn('token_hash')
    .dropColumn('created_at')
    .dropColumn('expires_at')
    .addColumn('token', 'text', (col) => col.notNull())
    .execute()
  await db.schema
    .alterTable('player')
    .dropColumn('password_hash')
    .execute()
}
