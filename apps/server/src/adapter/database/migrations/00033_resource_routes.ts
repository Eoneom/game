import {
  Kysely, sql
} from 'kysely'

/**
 * Slice 061: resource routes (recurring transports).
 * - `route`: one route of a player (endpoints, cargo, departure rule, state); `on_trip` is set from a departure until
 *   the carriers are home again, so a trip that vanished on the way is noticed (« Convoi perdu »).
 * - `route_carrier`: the carriers assigned to (reserved for) a route.
 * - `route_log`: trips and skipped departures, the last 20 per route kept.
 * - `movement.route_id`: the trip and its carriers' return trip; a deleted route leaves its trip running.
 * - `alliance_route_refusal`: players whose routes the player refuses.
 * - `report_delivery`: metadata of the new `delivery` report sent to an ally who receives a trip.
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await db.schema
    .createTable('route')
    .addColumn('id', 'uuid', (col) => col.primaryKey().defaultTo(sql`gen_random_uuid()`))
    .addColumn('player_id', 'uuid', (col) => col.notNull().references('player.id').onDelete('cascade'))
    .addColumn('name', 'text', (col) => col.notNull())
    .addColumn('origin_kind', 'text', (col) => col.notNull())
    .addColumn('origin_id', 'uuid', (col) => col.notNull())
    .addColumn('destination_kind', 'text', (col) => col.notNull())
    .addColumn('destination_id', 'uuid', (col) => col.notNull())
    .addColumn('cargo_json', 'jsonb', (col) => col.notNull())
    .addColumn('rule_json', 'jsonb', (col) => col.notNull())
    .addColumn('state', 'text', (col) => col.notNull())
    .addColumn('pause_reason', 'text')
    .addColumn('last_departure_at', 'timestamptz')
    .addColumn('on_trip', 'boolean', (col) => col.notNull().defaultTo(false))
    .addColumn('created_at', 'timestamptz', (col) => col.notNull().defaultTo(sql`now()`))
    .execute()
  await db.schema.createIndex('route_player_idx').on('route').column('player_id').execute()
  await db.schema.createIndex('route_origin_idx').on('route').columns([
    'origin_kind',
    'origin_id',
  ]).execute()
  await db.schema.createIndex('route_destination_idx').on('route').columns([
    'destination_kind',
    'destination_id',
  ]).execute()

  await db.schema
    .createTable('route_carrier')
    .addColumn('route_id', 'uuid', (col) => col.notNull().references('route.id').onDelete('cascade'))
    .addColumn('troop_code', 'text', (col) => col.notNull())
    .addColumn('count', 'integer', (col) => col.notNull())
    .addPrimaryKeyConstraint('route_carrier_pkey', [
      'route_id',
      'troop_code',
    ])
    .execute()

  await db.schema
    .createTable('route_log')
    .addColumn('id', 'uuid', (col) => col.primaryKey().defaultTo(sql`gen_random_uuid()`))
    .addColumn('route_id', 'uuid', (col) => col.notNull().references('route.id').onDelete('cascade'))
    .addColumn('at', 'timestamptz', (col) => col.notNull())
    .addColumn('kind', 'text', (col) => col.notNull())
    .addColumn('detail_json', 'jsonb', (col) => col.notNull())
    .execute()
  await db.schema.createIndex('route_log_route_at_idx').on('route_log').columns([
    'route_id',
    'at',
  ]).execute()

  await db.schema
    .alterTable('movement')
    .addColumn('route_id', 'uuid', (col) => col.references('route.id').onDelete('set null'))
    .execute()
  await db.schema.createIndex('movement_route_idx').on('movement').column('route_id').execute()

  await db.schema
    .createTable('alliance_route_refusal')
    .addColumn('player_id', 'uuid', (col) => col.notNull().references('player.id').onDelete('cascade'))
    .addColumn('refused_player_id', 'uuid', (col) => col.notNull().references('player.id').onDelete('cascade'))
    .addPrimaryKeyConstraint('alliance_route_refusal_pkey', [
      'player_id',
      'refused_player_id',
    ])
    .execute()

  await db.schema
    .createTable('report_delivery')
    .addColumn('report_id', 'uuid', (col) => col.primaryKey().references('report.id').onDelete('cascade'))
    .addColumn('sender_player_id', 'uuid', (col) => col.notNull())
    .addColumn('route_name', 'text', (col) => col.notNull())
    .execute()
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await db.schema.dropTable('report_delivery').execute()
  await db.schema.dropTable('alliance_route_refusal').execute()
  await db.schema.dropIndex('movement_route_idx').execute()
  await db.schema.alterTable('movement').dropColumn('route_id').execute()
  await db.schema.dropTable('route_log').execute()
  await db.schema.dropTable('route_carrier').execute()
  await db.schema.dropTable('route').execute()
}
