import {
  Kysely, sql
} from 'kysely'

/**
 * Slice 052: quests and achievements.
 * - `player_counter`: per-player cumulative counters of non-battle facts (battle counts are slice 054's
 *   `player_battle_record`), plus the technical rows `meta:evaluation` (evaluation lock) and `meta:backfill_version`.
 * - `player_objective`: Guide steps, daily / weekly Tasks, Story quests and world event rewards, one row each.
 * - `player_achievement`: one row per earned tier.
 * - `player.title_code`: the displayed Title.
 * The backfill runs at the server's boot, never here (migrations do not import app code).
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await db.schema
    .createTable('player_counter')
    .addColumn('player_id', 'uuid', (col) => col.notNull().references('player.id').onDelete('cascade'))
    .addColumn('code', 'text', (col) => col.notNull())
    .addColumn('value', 'bigint', (col) => col.notNull().defaultTo(0))
    .addColumn('updated_at', 'timestamptz', (col) => col.notNull().defaultTo(sql`now()`))
    .addPrimaryKeyConstraint('player_counter_pkey', [
      'player_id',
      'code',
    ])
    .execute()

  await db.schema
    .createTable('player_objective')
    .addColumn('id', 'uuid', (col) => col.primaryKey().defaultTo(sql`gen_random_uuid()`))
    .addColumn('player_id', 'uuid', (col) => col.notNull().references('player.id').onDelete('cascade'))
    .addColumn('kind', 'text', (col) => col.notNull())
    .addColumn('code', 'text', (col) => col.notNull())
    .addColumn('period_key', 'text')
    .addColumn('baseline', 'bigint', (col) => col.notNull().defaultTo(0))
    .addColumn('target', 'bigint', (col) => col.notNull())
    .addColumn('status', 'text', (col) => col.notNull())
    .addColumn('reward_json', 'jsonb', (col) => col.notNull().defaultTo(sql`'{}'::jsonb`))
    // Slice 053 world events; no foreign key, the table comes later.
    .addColumn('world_event_id', 'uuid')
    .addColumn('rerolled', 'boolean', (col) => col.notNull().defaultTo(false))
    .addColumn('backfilled', 'boolean', (col) => col.notNull().defaultTo(false))
    .addColumn('assigned_at', 'timestamptz', (col) => col.notNull().defaultTo(sql`now()`))
    .addColumn('completed_at', 'timestamptz')
    .addColumn('claimed_at', 'timestamptz')
    .addColumn('expires_at', 'timestamptz')
    .execute()

  await sql`CREATE UNIQUE INDEX player_objective_unique_idx ON player_objective (player_id, kind, code, (coalesce(period_key, '')))`.execute(db)

  await db.schema
    .createIndex('player_objective_player_status_idx')
    .on('player_objective')
    .columns([
      'player_id',
      'status',
    ])
    .execute()

  await db.schema
    .createTable('player_achievement')
    .addColumn('player_id', 'uuid', (col) => col.notNull().references('player.id').onDelete('cascade'))
    .addColumn('code', 'text', (col) => col.notNull())
    .addColumn('tier', 'text', (col) => col.notNull())
    .addColumn('earned_at', 'timestamptz', (col) => col.notNull())
    .addColumn('backfilled', 'boolean', (col) => col.notNull().defaultTo(false))
    .addPrimaryKeyConstraint('player_achievement_pkey', [
      'player_id',
      'code',
      'tier',
    ])
    .execute()

  await sql`CREATE INDEX player_achievement_player_earned_idx ON player_achievement (player_id, earned_at DESC)`.execute(db)

  await db.schema
    .alterTable('player')
    .addColumn('title_code', 'text')
    .execute()
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await db.schema.alterTable('player').dropColumn('title_code').execute()
  await db.schema.dropTable('player_achievement').execute()
  await db.schema.dropTable('player_objective').execute()
  await db.schema.dropTable('player_counter').execute()
}
