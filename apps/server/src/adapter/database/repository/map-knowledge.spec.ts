// Loads the repositories in their usual order (the generic repository imports the factory).
import '#adapter/factory'
import { setRootDatabase } from '#adapter/database/context'
import {
  down,
  up
} from '#adapter/database/migrations/00039_fog_and_reconnaissance'
import { PostgresMapKnowledgeRepository } from '#adapter/database/repository/map-knowledge'
import type { DB } from '#adapter/database/types'
import {
  DummyDriver,
  Kysely,
  PostgresAdapter,
  PostgresIntrospector,
  PostgresQueryCompiler
} from 'kysely'

/** Compiles the SQL against a dummy Postgres driver (no database) and records it (slice 064). */
describe('map knowledge persistence (slice 064)', () => {
  let queries: { sql: string, parameters: readonly unknown[] }[]
  let db: Kysely<DB>

  beforeEach(() => {
    queries = []
    db = new Kysely<DB>({
      dialect: {
        createAdapter: () => new PostgresAdapter(),
        createDriver: () => new DummyDriver(),
        createIntrospector: kysely => new PostgresIntrospector(kysely),
        createQueryCompiler: () => new PostgresQueryCompiler(),
      },
      log: event => {
        queries.push({
          sql: event.query.sql,
          parameters: event.query.parameters
        })
      },
    })
    setRootDatabase(db)
  })

  it('migration 00039 creates the fog tables, backfills, then drops the exploration tables last', async () => {
    await up(db as unknown as Kysely<unknown>)
    const sql = queries.map(query => query.sql)
    const index = (fragment: string) => sql.findIndex(statement => statement.includes(fragment))

    expect(sql[0]).toContain('create table "player_map"')
    expect(sql[0]).toContain('"mapped" bytea not null')
    expect(sql[0]).toContain('"fog_notice" boolean default false not null')
    expect(sql[index('create table "map_sighting"')]).toContain('constraint "map_sighting_pkey" primary key ("player_id", "x", "y", "kind")')
    expect(sql[index('create table "player_contact"')]).toContain('constraint "player_contact_pkey" primary key ("player_id", "other_player_id")')
    const field_post = sql[index('create table "field_post"')]
    expect(field_post).toContain('"kind" text default \'reconnaissance\' not null')
    expect(field_post).toContain('"stance" text default \'hold\' not null')
    expect(field_post).toContain('constraint "field_post_player_cell_unique" unique ("player_id", "cell_id")')
    expect(index('create table "report_exploration"')).toBeGreaterThan(0)
    expect(index('create table "report_contact"')).toBeGreaterThan(0)
    expect(index('alter table "movement" add column "arrive_at" timestamptz')).toBeGreaterThan(0)

    // The copy reads the players before anything is dropped; the old tables go only after it.
    const players = index('SELECT id, system_controlled FROM player')
    expect(players).toBeGreaterThan(index('alter table "movement"'))
    expect(sql.slice(-2)).toEqual([
      'drop table "exploration_cell"',
      'drop table "exploration"',
    ])
  })

  it('migration 00039 down rebuilds the exploration tables before dropping the fog tables', async () => {
    await down(db as unknown as Kysely<unknown>)
    const sql = queries.map(query => query.sql)
    expect(sql[0]).toContain('create table "exploration"')
    expect(sql[1]).toContain('create table "exploration_cell"')
    expect(sql[2]).toBe('SELECT player_id, mapped FROM player_map')
    expect(sql.slice(-8)).toEqual([
      'DELETE FROM player_counter WHERE code IN (\'cells_mapped\', \'first_contacts\', \'reconnaissance_hops\')',
      'alter table "movement" drop column "arrive_at"',
      'drop table "report_contact"',
      'drop table "report_exploration"',
      'drop table "field_post"',
      'drop table "player_contact"',
      'drop table "map_sighting"',
      'drop table "player_map"',
    ])
  })

  it('reveal creates the row if needed, then locks it before writing', async () => {
    // The dummy driver returns no row: the locked read throws after the insert and the select are compiled.
    await expect(new PostgresMapKnowledgeRepository().reveal({
      player_id: 'p1',
      indices: [ 0 ],
      at: 1_000,
    })).rejects.toThrow()
    expect(queries[0].sql).toContain('insert into "player_map"')
    expect(queries[0].sql).toContain('on conflict ("player_id") do nothing')
    expect(queries[1].sql).toContain('from "player_map" where "player_id" = $1 for update')
  })

  it('an unknown player reads as an empty map', async () => {
    const stored = await new PostgresMapKnowledgeRepository().get('p1')
    expect(stored).toMatchObject({
      player_id: 'p1',
      mapped_count: 0,
      revision: 0,
      fog_notice: false,
    })
    expect(queries[0].sql).toContain('"fog_notice"')
  })

  it('a sighting upsert keeps the latest one', async () => {
    await new PostgresMapKnowledgeRepository().upsertSightings([ {
      player_id: 'p1',
      coordinates: {
        x: 3,
        y: 4
      },
      kind: 'city',
      settlement_id: 's1',
      owner_player_id: 'p2',
      city_name: 'Rive',
      city_size: 2,
      outpost_type: null,
      seen_at: 1_000,
    } ] as never)
    expect(queries[0].sql).toContain('on conflict ("player_id", "x", "y", "kind") do update set')
    expect(queries[0].sql).toContain('where map_sighting.seen_at <= excluded.seen_at')
  })
})
