import {
  Kysely, sql
} from 'kysely'

/**
 * Slice 056: guilds (professions).
 * - `player`: the guild columns of §9, plus `guild_state_json` (cooldowns of the exclusives, board record, a received
 *   research agreement).
 * - `guild_job`: one guild board entry.
 * - `report_guild`: metadata of the new `guild` report type.
 * - `building.raised`: the building got its « Surélévation » level (one level above its maximum).
 * - `world.road_revision`: bumped by each « Tracer une route », part of the terrain ETag.
 * - Rows at 0 for the new buildings (every city), technologies (every player) and guild units (every city of a
 *   human player of a playable faction), like the Reliquaire of 050.
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await db.schema
    .alterTable('player')
    .addColumn('guild_code', 'text')
    .addColumn('guild_joined_at', 'timestamptz')
    .addColumn('guild_left_at', 'timestamptz')
    .addColumn('guild_change_count', 'integer', (col) => col.notNull().defaultTo(0))
    .addColumn('guild_boost_steps', 'smallint', (col) => col.notNull().defaultTo(0))
    .addColumn('guild_strikes_json', 'jsonb', (col) => col.notNull().defaultTo(sql`'{"at":[],"ban_until":null}'::jsonb`))
    .addColumn('guild_state_json', 'jsonb', (col) => col.notNull().defaultTo(sql`'{}'::jsonb`))
    .execute()

  await db.schema
    .createTable('guild_job')
    .addColumn('id', 'uuid', (col) => col.primaryKey().defaultTo(sql`gen_random_uuid()`))
    .addColumn('faction_code', 'text', (col) => col.notNull())
    .addColumn('guild_code', 'text', (col) => col.notNull())
    .addColumn('service_code', 'text', (col) => col.notNull())
    .addColumn('requester_id', 'uuid', (col) => col.notNull().references('player.id').onDelete('cascade'))
    .addColumn('taker_id', 'uuid', (col) => col.references('player.id').onDelete('set null'))
    .addColumn('status', 'text', (col) => col.notNull())
    .addColumn('params_json', 'jsonb', (col) => col.notNull())
    .addColumn('reward_water', 'integer', (col) => col.notNull())
    .addColumn('escrow_json', 'jsonb', (col) => col.notNull())
    .addColumn('payer_city_id', 'uuid', (col) => col.notNull())
    .addColumn('posted_at', 'timestamptz', (col) => col.notNull())
    .addColumn('taken_at', 'timestamptz')
    .addColumn('deadline_at', 'timestamptz')
    .addColumn('resolved_at', 'timestamptz')
    .addColumn('waiting_for_json', 'jsonb', (col) => col.notNull().defaultTo(sql`'{}'::jsonb`))
    .execute()
  await db.schema
    .createIndex('guild_job_board_idx')
    .on('guild_job')
    .columns([
      'faction_code',
      'guild_code',
      'status',
    ])
    .execute()
  await db.schema.createIndex('guild_job_requester_idx').on('guild_job').column('requester_id').execute()
  await db.schema.createIndex('guild_job_taker_idx').on('guild_job').column('taker_id').execute()

  await db.schema
    .createTable('report_guild')
    .addColumn('report_id', 'uuid', (col) => col.primaryKey().references('report.id').onDelete('cascade'))
    .addColumn('job_id', 'uuid')
    .addColumn('metadata_json', 'jsonb', (col) => col.notNull())
    .execute()

  await db.schema
    .alterTable('building')
    .addColumn('raised', 'boolean', (col) => col.notNull().defaultTo(false))
    .execute()

  await db.schema
    .alterTable('world')
    .addColumn('road_revision', 'integer', (col) => col.notNull().defaultTo(0))
    .execute()

  await sql`
    INSERT INTO building (city_id, code, level)
    SELECT c.id, codes.code, 0
    FROM city c
    CROSS JOIN (VALUES ('builders.workshop'), ('scholars.library'), ('merchants.house'), ('haulers.relay'),
      ('army.barracks'), ('wardens.repair'), ('diggers.mapper'), ('shadows.den')) AS codes(code)
    WHERE NOT EXISTS (SELECT 1 FROM building b WHERE b.city_id = c.id AND b.code = codes.code)
  `.execute(db)
  await sql`
    INSERT INTO technology (player_id, code, level)
    SELECT p.id, codes.code, 0
    FROM player p
    CROSS JOIN (VALUES ('builders.prefab'), ('scholars.reverse'), ('scholars.method'), ('diggers.stratigraphy')) AS codes(code)
    WHERE NOT EXISTS (SELECT 1 FROM technology t WHERE t.player_id = p.id AND t.code = codes.code)
  `.execute(db)
  await sql`
    INSERT INTO defense (player_id, city_id, code, count)
    SELECT c.player_id, c.id, codes.code, 0
    FROM city c
    CROSS JOIN (VALUES ('wardens.bulwark'), ('wardens.heavy_turret')) AS codes(code)
    WHERE NOT EXISTS (SELECT 1 FROM defense d WHERE d.city_id = c.id AND d.code = codes.code)
  `.execute(db)
  await sql`
    INSERT INTO troop (player_id, cell_id, code, count)
    SELECT c.player_id, c.cell_id, codes.code, 0
    FROM city c
    JOIN player p ON p.id = c.player_id
    CROSS JOIN (VALUES ('builders.engineer'), ('merchants.caravan'), ('haulers.megahauler'), ('army.elite'),
      ('army.breacher'), ('diggers.digger'), ('shadows.shade'), ('shadows.scavenger')) AS codes(code)
    WHERE p.system_controlled = false
      AND p.faction_code IN ('the_confederation', 'the_symbiosis', 'the_bastion_order')
      AND NOT EXISTS (
        SELECT 1 FROM troop t
        WHERE t.cell_id = c.cell_id AND t.player_id = c.player_id AND t.code = codes.code AND t.movement_id IS NULL
      )
  `.execute(db)
}

export async function down(db: Kysely<unknown>): Promise<void> {
  // Guild exclusives do not exist before this slice: their rows and queued work go with them.
  const buildings = sql`('builders.workshop', 'scholars.library', 'merchants.house', 'haulers.relay', 'army.barracks', 'wardens.repair', 'diggers.mapper', 'shadows.den')`
  const technologies = sql`('builders.prefab', 'scholars.reverse', 'scholars.method', 'diggers.stratigraphy')`
  const troops = sql`('builders.engineer', 'merchants.caravan', 'haulers.megahauler', 'army.elite', 'army.breacher', 'diggers.digger', 'shadows.shade', 'shadows.scavenger')`
  const defenses = sql`('wardens.bulwark', 'wardens.heavy_turret')`
  await sql`DELETE FROM building_upgrade_queue WHERE building_code IN ${buildings}`.execute(db)
  await sql`DELETE FROM building WHERE code IN ${buildings}`.execute(db)
  await sql`DELETE FROM technology_research_queue WHERE technology_code IN ${technologies}`.execute(db)
  await sql`DELETE FROM technology WHERE code IN ${technologies}`.execute(db)
  await sql`DELETE FROM troop_recruit_queue WHERE troop_code IN ${troops}`.execute(db)
  await sql`DELETE FROM troop WHERE code IN ${troops}`.execute(db)
  await sql`DELETE FROM defense_build_queue WHERE defense_code IN ${defenses}`.execute(db)
  await sql`DELETE FROM defense WHERE code IN ${defenses}`.execute(db)
  await sql`DELETE FROM report WHERE type = 'guild'`.execute(db)

  await db.schema.alterTable('world').dropColumn('road_revision').execute()
  await db.schema.alterTable('building').dropColumn('raised').execute()
  await db.schema.dropTable('report_guild').execute()
  await db.schema.dropTable('guild_job').execute()
  await db.schema
    .alterTable('player')
    .dropColumn('guild_state_json')
    .dropColumn('guild_strikes_json')
    .dropColumn('guild_boost_steps')
    .dropColumn('guild_change_count')
    .dropColumn('guild_left_at')
    .dropColumn('guild_joined_at')
    .dropColumn('guild_code')
    .execute()
}
