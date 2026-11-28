// Loads the repositories in their usual order (the generic repository imports the factory).
import '#adapter/factory'
import { setRootDatabase } from '#adapter/database/context'
import {
  down,
  up
} from '#adapter/database/migrations/00027_exploration_sites'
import { PostgresJournalRepository } from '#adapter/database/repository/journal'
import { PostgresSiteEventRepository } from '#adapter/database/repository/site-event'
import { PostgresSiteRepository } from '#adapter/database/repository/site'
import type { DB } from '#adapter/database/types'
import {
  DummyDriver,
  Kysely,
  PostgresAdapter,
  PostgresIntrospector,
  PostgresQueryCompiler
} from 'kysely'

/** Compiles the SQL against a dummy Postgres driver (no database) and records it (slice 049). */
describe('exploration persistence (slice 049)', () => {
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

  it('migration creates the tables, indexes and movement columns; down reverts them in order', async () => {
    await up(db as unknown as Kysely<unknown>)
    const sql = queries.map(query => query.sql).join('\n')
    expect(sql).toContain('create table "site"')
    expect(sql).toContain('"owner_player_id" uuid references "player" ("id") on delete cascade')
    expect(sql).toContain('CREATE INDEX site_public_active_idx ON site (spawned_at) WHERE kind = \'public\' AND depleted_at IS NULL')
    expect(sql).toContain('CREATE UNIQUE INDEX site_private_chain_idx ON site (owner_player_id, chain_id) WHERE kind <> \'public\'')
    expect(sql).toContain('constraint "site_visit_pkey" primary key ("site_id", "player_id")')
    expect(sql).toContain('"site_id" uuid references "site" ("id") on delete set null')
    expect(sql).toContain('create table "journal_fragment"')
    expect(sql).toContain('create table "chain_progress"')
    expect(sql).toContain('create table "world_journal_entry"')
    expect(sql).toContain('"report_id" uuid primary key references "report" ("id") on delete cascade')
    expect(sql).toContain('alter table "movement" add column "site_id" uuid, add column "site_stance" text, add column "site_event_id" uuid')

    queries = []
    await down(db as unknown as Kysely<unknown>)
    expect(queries.map(query => query.sql)).toEqual([
      'alter table "movement" drop column "site_event_id", drop column "site_stance", drop column "site_id"',
      'drop table "report_expedition"',
      'drop table "world_journal_entry"',
      'drop table "chain_progress"',
      'drop table "journal_fragment"',
      'drop table "site_event"',
      'drop table "site_visit"',
      'drop table "site"',
    ])
  })

  it('locks a site and a site event before changing them', async () => {
    await new PostgresSiteRepository().getForUpdate('s1')
    await new PostgresSiteEventRepository().getForUpdate('e1')
    expect(queries[0].sql).toMatch(/for update$/)
    expect(queries[1].sql).toMatch(/for update$/)
  })

  it('lists active public sites, surfacing sites and the viewer’s private ones', async () => {
    await new PostgresSiteRepository().listVisible({
      player_id: 'p1',
      at: 0,
    })
    expect(queries[0].sql).toContain('"site"."kind" = $1 and "site"."depleted_at" is null')
    expect(queries[0].sql).toContain('"site"."owner_player_id" = $')
  })

  it('never inserts a fragment twice', async () => {
    await new PostgresJournalRepository().addFragment({
      player_id: 'p1',
      fragment_id: 'frag.before.1',
      arc: 'before',
      title: 'T',
      rendered_text: 'X',
      site_event_id: null,
      acquired_at: 0,
      read_at: null,
    })
    expect(queries[0].sql).toContain('on conflict ("player_id", "fragment_id") do nothing returning "fragment_id"')
  })

  it('reads recent events of a site type from the snapshot', async () => {
    await new PostgresSiteEventRepository().listRecentEventIds({
      player_id: 'p1',
      site_type: 'bunker',
      limit: 3,
    })
    expect(queries[0].sql).toContain('site_snapshot_json->>\'type\' = $')
    expect(queries[0].sql).toContain('order by "resolved_at" desc limit $')
  })
})
