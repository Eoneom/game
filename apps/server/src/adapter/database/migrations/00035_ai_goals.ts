import {
  Kysely, sql
} from 'kysely'

/**
 * Slice 058: smarter AI players. `system_player_memory.memory_json` now holds the goal planner's memory (goals,
 * reserved city site, threats, attackers, abandoned outposts, decisions, pacing); no new column. The memories written by
 * the former priority lists are cleared so each AI starts from an empty brain. Outpost abandon needs no column.
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`DELETE FROM system_player_memory`.execute(db)
}

/** Nothing to restore: the former tick rebuilds its memory from empty fields. */
export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`DELETE FROM system_player_memory`.execute(db)
}
