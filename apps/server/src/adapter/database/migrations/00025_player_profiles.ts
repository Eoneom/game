import {
  Kysely, sql
} from 'kysely'

/**
 * Slice 054: player profiles.
 * - `player.created_at` (join date), backfilled with the earliest trace of each player (battle, report, alliance
 *   membership, chat message, letter), falling back to the migration time.
 * - `player_battle_record`: the battle counters of each player (single source of battle statistics, also read by
 *   slice 052). Filled by the battle outcome and by the `player.battle-record.backfill` job, never here
 *   (migrations do not import app code).
 * - `data_backfill`: generic progress of resumable data backfills; the `battle_record` row's `cutoff_at` is the
 *   migration time, so battles finished afterwards are only counted by the live path.
 * - `battle.movement_id` loses its foreign key: the attack movement is deleted when the battle ends, and the cascade
 *   deleted the battle row with it (and made the battle report insert fail). Battles are kept forever, as the record's
 *   backfill and biggest battle need; `report_battle.movement_id` already had no foreign key.
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await db.schema
    .alterTable('player')
    .addColumn('created_at', 'timestamptz', (col) => col.notNull().defaultTo(sql`now()`))
    .execute()

  await sql`
    UPDATE player p SET created_at = LEAST(
      (SELECT min(started_at) FROM battle WHERE attacker_player_id = p.id OR defender_player_id = p.id),
      (SELECT min(recorded_at) FROM report WHERE player_id = p.id),
      (SELECT min(joined_at) FROM alliance_member WHERE player_id = p.id),
      (SELECT min(created_at) FROM chat_message WHERE author_id = p.id),
      (SELECT min(sent_at) FROM mail WHERE sender_id = p.id),
      now()
    )
  `.execute(db)

  await db.schema
    .createTable('player_battle_record')
    .addColumn('player_id', 'uuid', (col) => col.primaryKey().references('player.id').onDelete('cascade'))
    .addColumn('attacks_won', 'integer', (col) => col.notNull().defaultTo(0))
    .addColumn('attacks_lost', 'integer', (col) => col.notNull().defaultTo(0))
    .addColumn('attacks_drawn', 'integer', (col) => col.notNull().defaultTo(0))
    .addColumn('defenses_held', 'integer', (col) => col.notNull().defaultTo(0))
    .addColumn('defenses_lost', 'integer', (col) => col.notNull().defaultTo(0))
    .addColumn('cities_captured', 'integer', (col) => col.notNull().defaultTo(0))
    .addColumn('units_destroyed', 'bigint', (col) => col.notNull().defaultTo(0))
    .addColumn('units_lost', 'bigint', (col) => col.notNull().defaultTo(0))
    .addColumn('loot_taken', 'bigint', (col) => col.notNull().defaultTo(0))
    .addColumn('biggest_battle_value', 'bigint', (col) => col.notNull().defaultTo(0))
    .addColumn('biggest_battle_id', 'uuid', (col) => col.references('battle.id'))
    .addColumn('updated_at', 'timestamptz', (col) => col.notNull().defaultTo(sql`now()`))
    .execute()

  await db.schema
    .createTable('data_backfill')
    .addColumn('key', 'text', (col) => col.primaryKey())
    .addColumn('cutoff_at', 'timestamptz', (col) => col.notNull())
    .addColumn('cursor', 'text')
    .addColumn('done_at', 'timestamptz')
    .execute()

  await sql`INSERT INTO data_backfill (key, cutoff_at, cursor, done_at) VALUES ('battle_record', now(), NULL, NULL)`.execute(db)

  await db.schema
    .alterTable('battle')
    .dropConstraint('battle_movement_id_fkey')
    .execute()
}

export async function down(db: Kysely<unknown>): Promise<void> {
  // NOT VALID: battles whose movement is gone stay.
  await sql`ALTER TABLE battle ADD CONSTRAINT battle_movement_id_fkey FOREIGN KEY (movement_id) REFERENCES movement (id) ON DELETE CASCADE NOT VALID`.execute(db)
  await db.schema.dropTable('data_backfill').execute()
  await db.schema.dropTable('player_battle_record').execute()
  await db.schema.alterTable('player').dropColumn('created_at').execute()
}
