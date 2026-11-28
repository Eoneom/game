// Loads the repositories in their usual order (the generic repository imports the factory).
import '#adapter/factory'
import { setRootDatabase } from '#adapter/database/context'
import {
  down,
  up
} from '#adapter/database/migrations/00029_world_events'
import { PostgresChatMessageRepository } from '#adapter/database/repository/chat-message'
import { PostgresMovementRepository } from '#adapter/database/repository/movement'
import { PostgresWorldEventRepository } from '#adapter/database/repository/world-event'
import type { DB } from '#adapter/database/types'
import {
  DummyDriver,
  Kysely,
  PostgresAdapter,
  PostgresIntrospector,
  PostgresQueryCompiler
} from 'kysely'

/** Compiles the SQL against a dummy Postgres driver (no database) and records it (slice 053). */
describe('world event persistence (slice 053)', () => {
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

  it('migration creates the world event tables, the horde columns, system chat and the two report tables', async () => {
    await up(db as unknown as Kysely<unknown>)
    const sql = queries.map(query => query.sql).join('\n')
    expect(sql).toContain('create table "world_event"')
    expect(sql).toContain('CREATE UNIQUE INDEX world_event_story_code_idx ON world_event (code) WHERE kind = \'story\'')
    expect(sql).toContain('create index "world_event_status_starts_idx" on "world_event" ("status", "starts_at")')
    expect(sql).toContain('constraint "world_event_participant_pkey" primary key ("world_event_id", "player_id")')
    expect(sql).toContain('INSERT INTO world_event_settings (id, anchor_at, scheduler_enabled) VALUES (1, now(), true)')
    expect(sql).toContain('alter table "movement" add column "world_event_id" uuid references "world_event" ("id") on delete set null')
    expect(sql).toContain('CREATE INDEX movement_world_event_idx ON movement (world_event_id) WHERE world_event_id IS NOT NULL')
    expect(sql).toContain('alter table "battle" add column "world_event_id" uuid')
    expect(sql).toContain('alter table "chat_message" alter column "author_id" drop not null')
    expect(sql).toContain('alter table "chat_message" add column "kind" text default \'player\' not null')
    expect(sql).toContain('create table "report_world_event"')
    expect(sql).toContain('create table "report_caravan"')

    queries = []
    await down(db as unknown as Kysely<unknown>)
    const reverted = queries.map(query => query.sql.trim())
    expect(reverted[0]).toBe('drop table "report_caravan"')
    expect(reverted).toContain('DELETE FROM chat_message WHERE author_id IS NULL')
    expect(reverted).toContain('alter table "chat_message" alter column "author_id" set not null')
    expect(reverted).toContain('DELETE FROM movement WHERE world_event_id IS NOT NULL')
    expect(reverted[reverted.length - 1]).toBe('drop table "world_event"')
  })

  it('fires a story event once per world (on conflict on the story index) and transitions conditionally', async () => {
    const repository = new PostgresWorldEventRepository()
    await repository.createStory({
      kind: 'story',
      code: 'story_gaze',
      status: 'scheduled',
      source: 'story',
      announce_at: 0,
      starts_at: 0,
      ends_at: 1,
      finished_at: null,
      region: null,
      point: null,
      params: {},
      state: {},
      created_by_player_id: null,
    })
    expect(queries[0].sql).toContain('on conflict ("code") where kind = \'story\' do nothing returning "id"')
    queries = []
    await repository.transition({
      id: '00000000-0000-4000-8000-000000000001',
      from: [ 'announced' ],
      to: 'active',
    })
    expect(queries[0].sql).toContain('where "id" = $2 and "status" in ($3)')
  })

  it('upserts participants additively and sums human counters', async () => {
    const repository = new PostgresWorldEventRepository()
    await repository.addToParticipant({
      world_event_id: 'e',
      player_id: 'p',
      delta: { score: 3 },
    }).catch(() => undefined)
    expect(queries[0].sql).toContain('"score" = world_event_participant.score + excluded.score')
    expect(queries[0].sql).toContain('returning (xmax = 0) as "created"')
    queries = []
    await repository.sumCounter('fragments_found')
    expect(queries[0].sql).toContain('"player"."system_controlled" = $1')
  })

  it('keeps horde movements out of the cap and announcements out of block filters', async () => {
    await new PostgresMovementRepository(db).countByPlayer({ player_id: 'p1' }).catch(() => undefined)
    expect(queries[0].sql).toContain('"world_event_id" is null')
    queries = []
    await new PostgresChatMessageRepository(db).listHistory({
      channel_key: 'global',
      viewer_id: '00000000-0000-4000-8000-000000000002',
      limit: 10,
    })
    expect(queries[0].sql).toContain('("author_id" is null or "author_id" not in')
  })
})
