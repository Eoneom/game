// Loads the repositories in their usual order (the generic repository imports the factory).
import '#adapter/factory'
import { setRootDatabase } from '#adapter/database/context'
import {
  down,
  up
} from '#adapter/database/migrations/00028_relics'
import { PostgresMovementRepository } from '#adapter/database/repository/movement'
import { PostgresRelicRepository } from '#adapter/database/repository/relic'
import type { DB } from '#adapter/database/types'
import {
  DummyDriver,
  Kysely,
  PostgresAdapter,
  PostgresIntrospector,
  PostgresQueryCompiler
} from 'kysely'

/** Compiles the SQL against a dummy Postgres driver (no database) and records it (slice 050). */
describe('relic persistence (slice 050)', () => {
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

  it('migration creates the relic tables, the concealed movements, the dig consolation and the Reliquaire rows', async () => {
    await up(db as unknown as Kysely<unknown>)
    const sql = queries.map(query => query.sql).join('\n')
    expect(sql).toContain('create table "relic_copy"')
    expect(sql).toContain('constraint "relic_copy_code_index_key" unique ("relic_code", "copy_index")')
    expect(sql).toContain('"cooldowns_json" jsonb default \'{}\'::jsonb not null')
    expect(sql).toContain('"copy_id" uuid not null references "relic_copy" ("id") on delete cascade')
    expect(sql).toContain('create index "relic_effect_city_ends_idx" on "relic_effect" ("city_id", "ends_at")')
    expect(sql).toContain('constraint "relic_knowledge_pkey" primary key ("player_id", "relic_code", "power_id")')
    expect(sql).toContain('"city_id" uuid not null unique')
    expect(sql).toContain('constraint "relic_world_trigger_pkey" primary key ("copy_id", "power_id", "player_id")')
    expect(sql).toContain('"report_id" uuid primary key references "report" ("id") on delete cascade')
    expect(sql).toContain('alter table "movement" add column "concealed" boolean default false not null')
    expect(sql).toContain('alter table "site" add column "consolation_at" timestamptz')
    expect(sql).toContain('SELECT c.id, \'reliquary\', 0')

    queries = []
    await down(db as unknown as Kysely<unknown>)
    expect(queries.map(query => query.sql.trim())).toEqual([
      'DELETE FROM building_upgrade_queue WHERE building_code = \'reliquary\'',
      'DELETE FROM building WHERE code = \'reliquary\'',
      'alter table "site" drop column "consolation_at"',
      'alter table "movement" drop column "concealed"',
      'drop table "report_relic"',
      'drop table "relic_world_trigger"',
      'drop table "relic_study"',
      'drop table "relic_seen"',
      'drop table "relic_knowledge"',
      'drop table "relic_effect"',
      'drop table "relic_copy"',
    ])
  })

  it('claims the first unclaimed copy under a skipping row lock', async () => {
    await new PostgresRelicRepository().claimUnclaimed({ relic_code: 'ostrel_prism' })
    expect(queries[0].sql).toContain('"state" = $2 order by "copy_index" limit $3 for update skip locked')
  })

  it('inserts missing copies without touching existing rows', async () => {
    await new PostgresRelicRepository().insertMissingCopies([
      {
        relic_code: 'varga_eye',
        copy_index: 1,
        dormant: true,
      },
    ])
    expect(queries[0].sql).toContain('on conflict ("relic_code", "copy_index") do nothing returning "id"')
  })

  it('reads only live effects and leaves concealed attacks out of incoming lists', async () => {
    await new PostgresRelicRepository().listLiveEffects({
      player_id: 'p1',
      at: 0,
    })
    expect(queries[0].sql).toContain('"ends_at" > $2')
    queries = []
    await new PostgresMovementRepository(db).listIncomingAttacks({ player_id: 'p1' })
    expect(queries[0].sql).toContain('"movement"."concealed" = $')
  })
})
